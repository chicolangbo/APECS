// ============================================================
//  APECS Engine — Tier 0~4 구현
//
//  Tier 4 (Expression Layer)는 플러그인 방식으로 교체 가능:
//    - TemplateExpressionLayer : LLM 없이 템플릿 문장 생성 (기본값)
//    - LLMExpressionLayer      : Anthropic API 호출 (api_key 필요)
//
//  npc_config.js의 expression.mode 값으로 선택:
//    mode: "template"  →  TemplateExpressionLayer
//    mode: "llm"       →  LLMExpressionLayer (api_key 입력 필요)
// ============================================================

// ──────────────────────────────────────────────────────────
//  Tier 0: Somatic Layer (신체 예산)
// ──────────────────────────────────────────────────────────
class SomaticLayer {
  constructor(cfg) {
    this.keys = ["energy", "arousal", "stress", "social_satiation", "safety"];
    this.state = {};
    this.setpoints = {};
    this.decays = {};

    for (const k of this.keys) {
      this.state[k] = cfg[k].initial;
      this.setpoints[k] = cfg[k].setpoint;
      this.decays[k] = cfg[k].decay;
    }

    this._prev_entropy = this._compute_entropy();
  }

  // 외부 이벤트 및 행동 효과 적용 + decay
  update(env_effects = {}, apply_decay = true) {
    for (const k of this.keys) {
      let v = this.state[k];

      // 이벤트 효과 적용
      if (env_effects[k] !== undefined) {
        v += env_effects[k];
      }

      // decay: setpoint 방향으로 자연 회복
      if (apply_decay) {
        const diff = this.setpoints[k] - v;
        v += Math.sign(diff) * Math.min(Math.abs(diff), this.decays[k]);
      }

      // 0~100 클리핑
      this.state[k] = Math.max(0, Math.min(100, v));
    }
  }

  _compute_entropy() {
    let sum = 0;
    for (const k of this.keys) {
      sum += Math.abs(this.state[k] - this.setpoints[k]) / 100;
    }
    return sum / this.keys.length;
  }

  // Tier 1로 출력: valence_raw, arousal_raw, entropy
  get_core_affect() {
    const entropy = this._compute_entropy();
    const valence_raw = -(entropy - this._prev_entropy);  // 엔트로피 감소 = 긍정
    const arousal_raw = this.state.arousal / 100;
    this._prev_entropy = entropy;
    return { valence_raw, arousal_raw, entropy };
  }

  // 가장 편차 큰 need 반환
  get_dominant_need() {
    let max_dev = -1, dominant = null;
    for (const k of this.keys) {
      const dev = Math.abs(this.state[k] - this.setpoints[k]);
      if (dev > max_dev) { max_dev = dev; dominant = k; }
    }
    return { need: dominant, deviation: max_dev };
  }

  snapshot() {
    return {
      state: { ...this.state },
      setpoints: { ...this.setpoints },
      entropy: this._compute_entropy(),
      dominant_need: this.get_dominant_need(),
    };
  }
}

// ──────────────────────────────────────────────────────────
//  Tier 1: Affective Construction Layer
// ──────────────────────────────────────────────────────────
class AffectiveConstructionLayer {
  constructor(emotion_concepts) {
    this.concepts = emotion_concepts;
    this.current_instance = null;
    this.chronic_valence_offset = 0;  // Tier 3에서 피드백
    this._pred_errors = [];           // 최근 예측 오차 이력
  }

  // context overlap 계산 (0~1)
  _context_overlap(current_ctx, concept_ctx) {
    if (!current_ctx.length || !concept_ctx.length) return 0;
    const intersection = current_ctx.filter(c => concept_ctx.includes(c)).length;
    return intersection / Math.max(current_ctx.length, concept_ctx.length);
  }

  // 2D 벡터 코사인 유사도 (valence, arousal)
  _cosine_sim(v1, a1, v2, a2) {
    const dot = v1 * v2 + a1 * a2;
    const mag1 = Math.sqrt(v1 * v1 + a1 * a1) || 1e-6;
    const mag2 = Math.sqrt(v2 * v2 + a2 * a2) || 1e-6;
    return dot / (mag1 * mag2);
  }

  // 감정 인스턴스 생성
  construct(valence_raw, arousal_raw, context_features, somatic_snapshot) {
    // chronic_valence_offset 반영 (기분 효과)
    const valence = Math.max(-1, Math.min(1, valence_raw + this.chronic_valence_offset));
    const arousal = Math.max(0, Math.min(1, arousal_raw));

    // 감정 개념 매칭
    let best_concept = null;
    let best_score = -Infinity;

    for (const c of this.concepts) {
      const cos_sim = this._cosine_sim(valence, arousal, c.valence, c.arousal);
      const ctx_overlap = this._context_overlap(context_features, c.context);
      const raw_score = 0.6 * cos_sim + 0.4 * ctx_overlap;
      const weighted_score = raw_score * c.personal_weight;

      if (weighted_score > best_score) {
        best_score = weighted_score;
        best_concept = c;
      }
    }

    const intensity = Math.max(0, Math.min(1, (best_score + 1) / 2));

    this.current_instance = {
      concept: best_concept.concept,
      valence: parseFloat(valence.toFixed(3)),
      arousal: parseFloat(arousal.toFixed(3)),
      intensity: parseFloat(intensity.toFixed(3)),
      match_score: parseFloat(best_score.toFixed(3)),
      context: [...context_features],
      somatic_snapshot: { energy: somatic_snapshot.energy, stress: somatic_snapshot.stress },
    };

    return this.current_instance;
  }

  // Tier 3 메타인지 → 기분 피드백
  set_chronic_valence(offset) {
    this.chronic_valence_offset = offset;
  }

  snapshot() {
    return { current: this.current_instance, chronic_offset: this.chronic_valence_offset };
  }
}

// ──────────────────────────────────────────────────────────
//  Tier 2: Cognitive Control Layer (ACT-R 기반)
// ──────────────────────────────────────────────────────────
class CognitiveControlLayer {
  constructor(chunks_cfg, rules_cfg) {
    // 청크 초기화 (access 이력 포함)
    this.chunks = chunks_cfg.map(c => ({
      ...c,
      activation: c.activation,
      access_history: [],   // 접근 타임스텝 목록
    }));

    this.rules = rules_cfg;

    // 버퍼 (각 1개씩)
    this.buffers = {
      goal: null,
      imaginal: null,
      declarative: null,
      social: null,
      emotion: null,
    };

    this._step = 0;
    this._ACTIVATION_THRESHOLD = 1.5;
    this._DECAY_D = 0.5;        // ACT-R 기억 감쇠 파라미터
    this._EMOTION_BOOST_GAMMA = 0.3;

    // 행동별 somatic 효과 테이블 (EFE 예측 + 실제 환류 공유)
    this.action_effects = {
      "도망치기":              { energy: -10, stress: -15, safety: +10 },
      "휴식 취하기":           { energy: +15, stress: -10, arousal: -10 },
      "친숙한 NPC에게 다가가기": { energy: -5,  social_satiation: +20 },
      "새로운 대상 탐색하기":   { energy: -8,  arousal: +10 },
      "대기하기":              {},
    };
  }

  // ACT-R 활성화 공식 + emotion_boost
  _compute_activation(chunk, current_emotion_concept) {
    const h = chunk.access_history;

    // 기본 활성화: ln(Σ t_j^(-d))
    let base = 0;
    if (h.length > 0) {
      let sum = 0;
      for (const t of h) {
        const age = Math.max(1, this._step - t);
        sum += Math.pow(age, -this._DECAY_D);
      }
      base = Math.log(sum);
    } else {
      // 이력 없으면 초기값 유지
      base = chunk.activation;
    }

    // emotion_boost: 현재 감정 태그와 청크 태그 overlap
    let emotion_boost = 0;
    if (current_emotion_concept) {
      const concept_map = {
        joy: ["social_positive", "goal_achieved"],
        fear: ["fear", "anxiety", "threat"],
        anxiety: ["anxiety", "uncertain_threat"],
        curiosity: ["curiosity", "novel"],
        contentment: ["contentment", "safety", "need_satisfied"],
        sadness: ["loss", "separation"],
        anger: ["obstacle", "injustice"],
        pride: ["self_achievement", "goal_achieved"],
        surprise: ["unexpected"],
        disgust: ["violation"],
      };
      const related = concept_map[current_emotion_concept] || [];
      const overlap = chunk.emotion_tags.filter(t => related.includes(t)).length;
      emotion_boost = this._EMOTION_BOOST_GAMMA * (overlap / Math.max(chunk.emotion_tags.length, 1));
    }

    return base + emotion_boost;
  }

  // 청크 활성화 업데이트
  _refresh_activations(emotion_concept) {
    for (const chunk of this.chunks) {
      chunk.activation = this._compute_activation(chunk, emotion_concept);
    }
  }

  // EFE 기반 규칙 선택
  select_rule(somatic_state, emotion_instance, active_goal) {
    this._step++;
    const emotion_concept = emotion_instance ? emotion_instance.concept : null;
    this._refresh_activations(emotion_concept);

    // 조건 충족 + EFE 최소 규칙 선택
    let best_rule = null;
    let best_efe = Infinity;

    for (const rule of this.rules) {
      if (!this._check_condition(rule.condition, somatic_state, emotion_instance)) continue;

      const efe = this._compute_efe(rule, somatic_state, active_goal);
      if (efe < best_efe) {
        best_efe = efe;
        best_rule = rule;
      }
    }

    // 버퍼 업데이트
    this.buffers.goal = active_goal;
    this.buffers.emotion = emotion_instance;

    // 가장 활성화된 청크 declarative buffer에
    const top_chunk = this.chunks.reduce((a, b) => a.activation > b.activation ? a : b);
    this.buffers.declarative = top_chunk.activation >= this._ACTIVATION_THRESHOLD ? top_chunk : null;

    if (best_rule) {
      // 접근 기록
      if (this.buffers.declarative) {
        this.buffers.declarative.access_history.push(this._step);
      }
    }

    return {
      rule: best_rule,
      efe: parseFloat(best_efe.toFixed(3)),
      top_chunks: this._get_top_chunks(3),
    };
  }

  _check_condition(cond, somatic, emotion) {
    for (const [key, val] of Object.entries(cond)) {
      if (key.endsWith("_below")) {
        const varName = key.replace("_below", "");
        if (somatic[varName] === undefined) return false;
        if (somatic[varName] >= val) return false;
      } else if (key.endsWith("_above")) {
        const varName = key.replace("_above", "");
        if (varName === "curiosity") {
          // 감정 intensity 체크
          if (!emotion || emotion.concept !== "curiosity") return false;
          if (emotion.intensity < val) return false;
        } else {
          if (somatic[varName] === undefined) return false;
          if (somatic[varName] <= val) return false;
        }
      }
    }
    return true;
  }

  // EFE 근사: efe_base + allostatic_cost - goal_bonus + buffer_modifier
  _compute_efe(rule, somatic, active_goal) {
    let cost = 0;

    // 행동 비용 추정: 공유 action_effects 테이블 사용
    const effects = this.action_effects[rule.action] || {};
    for (const [k, delta] of Object.entries(effects)) {
      if (somatic[k] !== undefined) {
        const after = Math.max(0, Math.min(100, somatic[k] + delta));
        const before_dev = Math.abs(somatic[k] - 70);      // setpoint 근사치 70
        const after_dev = Math.abs(after - 70);
        cost += (after_dev - before_dev) / 100;
      }
    }

    // 목표와의 연관성 보너스
    const goal_bonus = this._goal_rule_alignment(active_goal, rule.id);

    // 선언적 버퍼 청크의 emotion_tags ↔ rule 정서 정렬 보정
    // align: 기억이 이 행동을 지지 → EFE 감소 / conflict: 기억이 이 행동에 저항 → EFE 증가
    let buffer_modifier = 0;
    const buf = this.buffers.declarative;
    if (buf && buf.emotion_tags) {
      const align_count = (rule.emotion_alignment_tags || [])
        .filter(t => buf.emotion_tags.includes(t)).length;
      const conflict_count = (rule.emotion_conflict_tags || [])
        .filter(t => buf.emotion_tags.includes(t)).length;
      buffer_modifier = -0.05 * align_count + 0.05 * conflict_count;
    }

    return rule.efe_base + cost - goal_bonus + buffer_modifier;
  }

  _goal_rule_alignment(goal, rule_id) {
    const alignment = {
      L0_survival: { flee: 0.3, rest: 0.2 },
      L1_social:   { socialize: 0.3 },
      L2_identity: { explore: 0.1 },
      L3_growth:   { explore: 0.2 },
    };
    return (alignment[goal] && alignment[goal][rule_id]) || 0;
  }

  _get_top_chunks(n) {
    return [...this.chunks]
      .sort((a, b) => b.activation - a.activation)
      .slice(0, n)
      .map(c => ({
        id: c.id,
        type: c.type,
        slots: c.slots,
        activation: parseFloat(c.activation.toFixed(3)),
        emotion_tags: c.emotion_tags,
      }));
  }

  snapshot() {
    return {
      buffers: { ...this.buffers },
      top_chunks: this._get_top_chunks(3),
    };
  }
}

// ──────────────────────────────────────────────────────────
//  Tier 3: Self-Model Layer (자아 모델)
// ──────────────────────────────────────────────────────────
class SelfModelLayer {
  constructor(goal_weights, identity_claims, identity_update_interval = 10) {
    this.goal_weights = { ...goal_weights };
    this.narrative = {
      identity_chunks: identity_claims.map(c => ({ ...c })),
      episode_buffer: [],
      narrative_coherence: 0.7,
    };
    this._goal_outcomes = [];   // 최근 20스텝 달성 여부 (boolean)
    this._step = 0;
    // 정체성·서사 일관성 갱신 주기 (에피소드는 매 step 기록, 정체성 갱신은 N step마다)
    this._identity_update_interval = identity_update_interval;
  }

  // 현재 활성 목표 계산
  compute_active_goal(somatic_state) {
    const urgency = {};

    urgency.L0_survival = this.goal_weights.L0_survival
      * Math.max(1, (50 - somatic_state.energy) / 10 + (50 - somatic_state.safety) / 10);

    urgency.L1_social = this.goal_weights.L1_social
      * Math.max(1, (60 - somatic_state.social_satiation) / 10);

    urgency.L2_identity = this.goal_weights.L2_identity
      * (1 / (1 + this._recent_success_rate()));

    urgency.L3_growth = this.goal_weights.L3_growth;

    const active = Object.entries(urgency).reduce((a, b) => a[1] > b[1] ? a : b);
    return { goal: active[0], urgency: parseFloat(active[1].toFixed(3)), all: urgency };
  }

  _recent_success_rate(window = 20) {
    const recent = this._goal_outcomes.slice(-window);
    if (!recent.length) return 0.5;
    return recent.filter(Boolean).length / recent.length;
  }

  // 에피소드 기록 + 내러티브 일관성 업데이트
  update_narrative(event_name, emotion_instance, action, goal) {
    this._step++;
    const episode = {
      step: this._step,
      event: event_name,
      emotion: emotion_instance ? emotion_instance.concept : null,
      action,
      goal,
      timestamp: Date.now(),
    };
    this.narrative.episode_buffer.push(episode);
    if (this.narrative.episode_buffer.length > 30) {
      this.narrative.episode_buffer.shift();
    }

    // 정체성·서사 일관성 갱신은 N step마다 1회 (에피소드는 매 step 기록)
    if (this._step % this._identity_update_interval === 0) {
      const coherence_delta = this._check_narrative_coherence(emotion_instance, action);
      this.narrative.narrative_coherence = Math.max(
        0, Math.min(1, this.narrative.narrative_coherence + coherence_delta)
      );
      this._update_identity_evidence(emotion_instance);
    }

    // 목표 달성 여부 (단순화: L0 위협 상황에서 flee 선택 = 성공)
    const achieved = this._assess_goal_achievement(goal, action, episode);
    this._goal_outcomes.push(achieved);
    if (this._goal_outcomes.length > 20) this._goal_outcomes.shift();
  }

  _check_narrative_coherence(emotion, action) {
    if (!emotion) return 0;
    // 호기심 관련 행동이 일관성 증가
    if (emotion.concept === "curiosity" && action === "새로운 대상 탐색하기") return 0.05;
    if (emotion.concept === "fear" && action === "도망치기") return 0.03;
    // 정체성과 충돌하는 행동
    if (emotion.concept === "joy" && action === "도망치기") return -0.02;
    return 0.01;
  }

  _update_identity_evidence(emotion) {
    if (!emotion) return;
    for (const ic of this.narrative.identity_chunks) {
      if (ic.claim.includes("호기심") && emotion.concept === "curiosity") {
        ic.evidence_count++;
        ic.confidence = Math.min(1, ic.confidence + 0.01);
      }
      if (ic.claim.includes("위험") && (emotion.concept === "fear" || emotion.concept === "anxiety")) {
        ic.evidence_count++;
        ic.confidence = Math.min(1, ic.confidence + 0.01);
      }
    }
  }

  _assess_goal_achievement(goal, action, ep) {
    if (goal === "L0_survival" && (action === "도망치기" || action === "휴식 취하기")) return true;
    if (goal === "L1_social" && action === "친숙한 NPC에게 다가가기") return true;
    if (goal === "L3_growth" && action === "새로운 대상 탐색하기") return true;
    return false;
  }

  // 자기 효능감 → chronic valence offset 계산
  compute_chronic_valence_offset() {
    const efficacy = this._recent_success_rate();
    return Math.tanh(efficacy - 0.5) * 0.3;
  }

  self_efficacy() {
    return parseFloat(this._recent_success_rate().toFixed(3));
  }

  snapshot() {
    return {
      narrative: {
        identity_chunks: this.narrative.identity_chunks.map(ic => ({ ...ic })),
        narrative_coherence: parseFloat(this.narrative.narrative_coherence.toFixed(3)),
        recent_episodes: this.narrative.episode_buffer.slice(-5),
      },
      self_efficacy: this.self_efficacy(),
      chronic_valence_offset: parseFloat(this.compute_chronic_valence_offset().toFixed(3)),
    };
  }
}

// ──────────────────────────────────────────────────────────
//  APECSEngine — 전체 계층 오케스트레이션
// ──────────────────────────────────────────────────────────
class APECSEngine {
  constructor(config) {
    this.config = config;
    this.tier0 = new SomaticLayer(config.somatic);
    this.tier1 = new AffectiveConstructionLayer(config.emotion_concepts);
    this.tier2 = new CognitiveControlLayer(config.initial_chunks, config.production_rules);
    this.tier3 = new SelfModelLayer(
      config.goal_weights,
      config.identity_claims,
      config.simulation?.tier3_identity_update_interval ?? 10
    );

    // Tier 4: config.expression.mode에 따라 자동 선택
    const expr = config.expression || {};
    if (expr.mode === "llm") {
      this.tier4 = new LLMExpressionLayer(expr.llm || {});
    } else {
      this.tier4 = new TemplateExpressionLayer();
    }

    this._step_count = 0;
    this._last_event = null;
    this._last_result = null;
  }

  // Tier 4에 전달할 구조화된 컨텍스트 빌드
  buildExpressionContext(result = this._last_result) {
    if (!result) return null;
    const GOAL_KO = {
      L0_survival: "생존 유지", L1_social: "사회적 연결",
      L2_identity: "정체성 표현", L3_growth: "성장과 탐색",
    };
    const identity_summary = result.tier3.narrative.identity_chunks
      .filter(ic => ic.confidence > 0.55)
      .map(ic => ic.claim)
      .join(", ") || "자기 서사 없음";

    return {
      character_name: this.config.character.name,
      current_emotion: {
        concept:   result.tier1.emotion.concept,
        valence:   result.tier1.emotion.valence,
        arousal:   result.tier1.emotion.arousal,
        intensity: result.tier1.emotion.intensity,
      },
      selected_action:   result.selected_action,
      active_goal:       GOAL_KO[result.active_goal.goal] || result.active_goal.goal,
      narrative_context: identity_summary,
      body_state: {
        energy:  result.tier0.state.energy,
        stress:  result.tier0.state.stress,
        arousal: result.tier0.state.arousal,
      },
      event_context: result.event,
      step: result.step,
    };
  }

  // 비동기 언어 표현 생성 (step()과 분리되어 있음)
  async express(result = this._last_result) {
    const ctx = this.buildExpressionContext(result);
    if (!ctx) return null;
    return await this.tier4.generate(ctx);
  }

  // 한 스텝 실행
  step(event = { name: "없음", somatic_effects: {}, context: [] }) {
    this._step_count++;
    this._last_event = event;

    // --- Tier 0: 신체 예산 업데이트 ---
    this.tier0.update(
      event.somatic_effects || {},
      this.config.simulation.decay_per_step
    );
    const somatic_snap = this.tier0.snapshot();
    const { valence_raw, arousal_raw } = this.tier0.get_core_affect();

    // --- Tier 3: 활성 목표 계산 (Tier 2 전에) ---
    const goal_result = this.tier3.compute_active_goal(somatic_snap.state);

    // --- Tier 1: 감정 구성 ---
    const chronic_offset = this.tier3.compute_chronic_valence_offset();
    this.tier1.set_chronic_valence(chronic_offset);
    const emotion = this.tier1.construct(
      valence_raw, arousal_raw,
      event.context || [],
      somatic_snap.state
    );

    // --- Tier 2: 기억 검색 + 규칙 선택 ---
    const cognitive_result = this.tier2.select_rule(
      somatic_snap.state,
      emotion,
      goal_result.goal
    );

    // --- 행동 효과 자동 환류 (폐쇄 루프) ---
    // 선택된 행동의 somatic 효과를 즉시 Tier 0에 반영
    // decay 없이 효과만 적용 (decay는 이미 이번 step 시작 시 적용됨)
    if (this.config.simulation.auto_apply_action_effects) {
      const selected_action = cognitive_result.rule?.action;
      const action_fx = this.tier2.action_effects[selected_action] || {};
      if (Object.keys(action_fx).length > 0) {
        this.tier0.update(action_fx, false);
      }
    }

    // --- Tier 3: 서사 업데이트 ---
    this.tier3.update_narrative(
      event.name,
      emotion,
      cognitive_result.rule ? cognitive_result.rule.action : "없음",
      goal_result.goal
    );

    this._last_result = {
      step: this._step_count,
      event: event.name,
      tier0: this.tier0.snapshot(),   // 행동 환류 후의 최종 상태
      tier1: { emotion, valence_raw, arousal_raw },
      tier2: cognitive_result,
      tier3: this.tier3.snapshot(),
      active_goal: goal_result,
      selected_action: cognitive_result.rule ? cognitive_result.rule.action : "대기하기",
    };

    return this._last_result;
  }

  get_snapshot() {
    return this._last_result;
  }

  reset() {
    this.tier0 = new SomaticLayer(this.config.somatic);
    this.tier1 = new AffectiveConstructionLayer(this.config.emotion_concepts);
    this.tier2 = new CognitiveControlLayer(this.config.initial_chunks, this.config.production_rules);
    this.tier3 = new SelfModelLayer(
      this.config.goal_weights,
      this.config.identity_claims,
      this.config.simulation?.tier3_identity_update_interval ?? 10
    );
    // tier4는 stateless이므로 재초기화 불필요
    this._step_count = 0;
    this._last_event = null;
    this._last_result = null;
  }
}

// ──────────────────────────────────────────────────────────
//  Tier 4: Expression Layer (플러그인 가능한 언어 표현 계층)
//
//  아키텍처 원칙:
//    - 이 계층은 결정자가 아님. Tier 2가 선택한 action을 사후 언어화(confabulation)할 뿐.
//    - generate(context)는 항상 Promise<string>을 반환.
//    - context 구조는 APECSEngine.buildExpressionContext() 참고.
// ──────────────────────────────────────────────────────────

class ExpressionLayer {
  // @param _context {object} — APECSEngine.buildExpressionContext() 반환값
  // @returns Promise<string>
  async generate(_context) {
    throw new Error("ExpressionLayer.generate() must be implemented by subclass");
  }
}

// ── Template Expression Layer ─────────────────────────────
//  LLM 없이 템플릿 문장으로 감정 표현. 즉시 반환.
// ─────────────────────────────────────────────────────────
class TemplateExpressionLayer extends ExpressionLayer {
  async generate(context) {
    const { character_name: name, current_emotion: e, selected_action: action } = context;

    const intensity_adv =
      e.intensity > 0.75 ? "강하게 " :
      e.intensity > 0.45 ? "" :
      "희미하게 ";

    const emotion_phrases = {
      joy:         `${intensity_adv}기쁨이 느껴진다`,
      sadness:     `${intensity_adv}마음이 무겁다`,
      fear:        `${intensity_adv}두려움이 밀려온다`,
      anger:       `${intensity_adv}화가 치민다`,
      curiosity:   `${intensity_adv}호기심이 일어난다`,
      disgust:     `${intensity_adv}불쾌함을 느낀다`,
      surprise:    `예상치 못한 일이다`,
      contentment: `${intensity_adv}편안하다`,
      anxiety:     `${intensity_adv}불안감이 든다`,
      pride:       `${intensity_adv}뿌듯함이 느껴진다`,
    };

    const emotion_str = emotion_phrases[e.concept] || `${e.concept}을 느낀다`;

    // 행동별 사후 합리화 (confabulation)
    const action_rationale = {
      "도망치기":              "지금은 피하는 게 맞다.",
      "휴식 취하기":           "잠깐 쉬어야 할 것 같다.",
      "친숙한 NPC에게 다가가기": "누군가를 만나고 싶다.",
      "새로운 대상 탐색하기":   "저게 뭔지 알아봐야겠다.",
      "대기하기":              "지금은 기다리는 게 낫다.",
    };

    const rationale = action_rationale[action] || `${action}을/를 선택한다.`;
    return `[${name}] ${emotion_str}. ${rationale}`;
  }
}

// ── LLM Expression Layer ──────────────────────────────────
//  Anthropic API를 호출하여 자연스러운 언어 표현을 생성.
//  npc_config.js의 expression.llm.api_key 필요.
// ─────────────────────────────────────────────────────────
class LLMExpressionLayer extends ExpressionLayer {
  constructor(options = {}) {
    super();
    this.api_key    = options.api_key    || "";
    this.model      = options.model      || "claude-haiku-4-5-20251001";
    this.max_tokens = options.max_tokens || 150;
    this.system_prompt = options.system_prompt || this._default_system_prompt();
  }

  _default_system_prompt() {
    return `너는 AI NPC야.
아래 JSON은 네 내부 상태야. 이미 결정된 감정과 행동을 바탕으로
캐릭터로서 자연스러운 독백이나 말을 1~2 문장으로 표현해.
- 데이터 수치를 직접 언급하지 마.
- 1인칭으로, 캐릭터답게 말해.
- 행동에 대한 이유는 사후 합리화처럼 들려도 괜찮아 (이미 결정된 행동을 설명하는 것이니까).`;
  }

  async generate(context) {
    if (!this.api_key) {
      return "[LLM 오류] api_key가 설정되지 않았습니다. npc_config.js의 expression.llm.api_key를 입력하세요.";
    }

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.api_key,
        "anthropic-version": "2023-06-01",
        // 브라우저에서 직접 API 호출 시 필요한 헤더
        "anthropic-dangerous-direct-browser-ipc": "true",
      },
      body: JSON.stringify({
        model:      this.model,
        max_tokens: this.max_tokens,
        system:     this.system_prompt,
        messages: [{
          role: "user",
          content: JSON.stringify(context, null, 2),
        }],
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(`API ${response.status}: ${err.error?.message || response.statusText}`);
    }

    const data = await response.json();
    return data.content[0].text.trim();
  }
}
