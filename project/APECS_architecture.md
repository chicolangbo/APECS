# APECS: Affective Predictive Engine with Cognitive Scaffold
**감정적 예측 엔진 + 인지 스캐폴드**

> 인간처럼 자아와 감정을 가진 AI NPC를 위한 통합 아키텍처

---

## 1. 설계 배경: ACT-R과 감정 구성주의는 충돌하는가?

### 표면적 충돌

| 차원 | ACT-R | 감정 구성주의 (TCE) |
|---|---|---|
| 보상의 원천 | 외부 목표 기반 EU | 내부 알로스타시스 |
| 감정의 위치 | 부가적 모듈 | 인지 전반에 침투 |
| 의사결정 순서 | 합리적 규칙 → 행동 | 감정 → 행동 → 사후 합리화 |
| 구조 | 엄격한 모듈 분리 | 모든 기능의 통합 |

### 해결: Active Inference가 두 이론을 통합한다

```
ACT-R의 EU     = P(success) × Reward - Cost
Active Inference = -E[prediction_accuracy] + E[information_gain]
```

이 둘은 **수학적으로 동형**이다.
- Reward = 낮은 놀라움 = 알로스타틱 선호 달성
- Cost = 알로스타틱 소모 (신체 예산 비용)

**결론**: ACT-R의 보상 함수를 *알로스타틱 편차*로 정의하면 두 이론은 통합된다.
감정 구성주의만으로는 인지 제어 엔진이 없고, ACT-R만으로는 감정과 자아가 없다.
Active Inference가 둘의 접착제 역할을 한다.

---

## 2. 이론적 기여 요약

### ACT-R에서 보존
- 청크 기반 선언적 기억 + 활성화 공식
- 버퍼 병목 구조 (주의 제한의 계산 모델)
- Production Rule 구조 (효용 계산은 자유 에너지로 대체)
- 학습 메커니즘: 청크 강화, 지식 컴파일, 확률적 망각

### 감정 구성주의에서 보존
- 내수용 감각 기반 핵심 감정 (valence × arousal)
- 알로스타시스를 근본 드라이브로
- 감정 개념 라이브러리 (학습된 예측 범주, 하드코딩 없음)
- 구성된 감정: 맥락에 따라 동일 자극 → 다른 감정

### Active Inference / 자유 에너지 원리에서 추가
- 지각과 행동을 하나의 원리로 통합 (FEP)
- **Valence = 모델 신뢰도 변화율** (Hesp et al. 2021 — 구현 가능한 수식)
- 필요 상태 = 퍼져있는 놀라움 (Bosulu et al. 2024)
- 계층적 생성 모델: 신체 → 인지 → 행동 연결

---

## 3. 5계층 구조 (APECS)

```
┌──────────────────────────────────────────────────────┐
│  Tier 4: Expression Layer                            │
│  LLM — 사후 언어화, 감정 표현, 행동 서술             │
│  (의사결정자 아님. Confabulation 역할)               │
├──────────────────────────────────────────────────────┤
│  Tier 3: Self-Model Layer                            │
│  다층 목표 계층 + 내러티브 자아 + 메타인지 모니터    │
│  + 사회 모델 (Theory of Mind 기초)                   │
├──────────────────────────────────────────────────────┤
│  Tier 2: Cognitive Control Layer (ACT-R 기반)        │
│  선언적 기억 (청크 + 활성화) + Production Rules      │
│  (규칙 선택을 Expected Free Energy로 수행)           │
├──────────────────────────────────────────────────────┤
│  Tier 1: Affective Construction Layer                │
│  Active Inference Core + 감정 개념 라이브러리        │
│  핵심감정(valence×arousal) → 감정 인스턴스 생성      │
├──────────────────────────────────────────────────────┤
│  Tier 0: Somatic Layer (신체 예산)                   │
│  알로스타틱 변수들 — 에너지, 각성, 스트레스 등      │
│  근본 드라이브 생성                                   │
└──────────────────────────────────────────────────────┘
```

---

## 4. 각 계층 상세 설계

---

### Tier 0: Somatic Layer (신체 예산)

**목적**: 알로스타시스 — 예측적 내부 자원 관리. 모든 감정과 동기의 근원.

**핵심 변수** (연속 스칼라 0~100):

| 변수 | 의미 | setpoint 예시 |
|---|---|---|
| `energy` | 신체 에너지 | 70 |
| `arousal` | 각성 수준 | 50 |
| `stress` | 인지 부하 / 위협 | 20 |
| `social_satiation` | 사회적 연결감 | 60 |
| `safety` | 물리적/심리적 안전감 | 80 |

**업데이트 공식**:
```
# 이벤트 효과 적용 후 setpoint 방향으로 자연 회복
delta = setpoint_i - variable_t
variable_t+1 = clip(variable_t + environmental_effect + sign(delta) × min(|delta|, decay_i), 0, 100)
```
- `decay_i`: 변수별 회복 속도. setpoint와 차이가 decay보다 작으면 setpoint로 수렴
- 단순 감쇠(`- decay_rate`)가 아닌 **양방향 항상성 회복** 방식

**동기 강도 계산**:
```
need_entropy = Σ |current_i - setpoint_i| / 100 / N    # N = 변수 개수
```
- 모든 변수의 범위가 0~100으로 통일되어 100을 공통 정규화 분모로 사용
- need_entropy가 높을수록 행동 동기가 강해짐
- 개별 변수별 편차가 가장 큰 것이 현재 가장 강한 need

**Tier 1로 출력**:
```
valence_raw = -(entropy_t - entropy_{t-1})    # 엔트로피 감소 속도 → 긍정 감정 (이산 근사)
arousal_raw = arousal / 100                   # 0~100 → 0~1 정규화 후 전달
```

---

### Tier 1: Affective Construction Layer (감정 구성)

**목적**: 내수용 신호 + 환경 맥락을 구체적 감정 인스턴스로 구성 (Barrett TCE)

#### 1-A. Active Inference Core

**이론 근거**: Hesp et al. (2021) — 깊은 감정은 모델 신뢰의 함수

```
valence = -Δβ̄ = -(β_t - β_{t-1})
         = 행동 모델 신뢰도의 변화율
         → 신뢰 상승 시 positive, 하락 시 negative

arousal = Σ|prediction_error_i|     # 예측 오차의 총합
```

**작동 과정**:
1. 현재 상태 예측 모델 유지 (신체 상태 + 환경 상태)
2. 실제 신호 도착 → prediction error 계산
3. 모델 업데이트 → 신뢰도 변화 계산 → valence 산출
4. Tier 2 Production Rule 선택 시 EFE 계산에 활용

#### 1-B. Emotion Concept Library

**개념**: 감정은 하드코딩된 반응이 아니라 *학습된 예측 범주*

각 감정 개념은 프로토타입으로 저장:
```json
{
  "concept": "curiosity",
  "prototype": {
    "valence": 0.4,
    "arousal": 0.6,
    "context_features": ["novel_stimulus", "safe_environment", "low_stress"]
  },
  "personal_weight": 1.2,
  "cultural_tag": "universal"
}
```

**매칭 알고리즘**:
```
match_score(concept_k) = α × cosine_sim(affect_vector, prototype_k)
                       + β × context_overlap(current_context, context_features_k)

selected_concept = argmax match_score
```

**기본 감정 개념 라이브러리** (초기 10개, 경험으로 확장):

| 개념 | valence | arousal | 주요 맥락 |
|---|---|---|---|
| joy | +0.8 | 0.6 | goal_achieved, social_positive |
| sadness | -0.6 | 0.2 | loss, separation |
| fear | -0.7 | 0.9 | threat, uncertainty |
| anger | -0.5 | 0.9 | obstacle, injustice |
| curiosity | +0.4 | 0.6 | novel, safe |
| disgust | -0.6 | 0.5 | violation, contamination |
| surprise | 0.0 | 0.9 | unexpected |
| contentment | +0.6 | 0.2 | need_satisfied |
| anxiety | -0.5 | 0.7 | uncertain_threat |
| pride | +0.7 | 0.5 | self_achievement |

#### 1-C. Emotion Instance 생성

```python
emotion_instance = {
    "concept": "curiosity",
    "valence": 0.42,            # Active Inference에서 계산된 값
    "arousal": 0.61,
    "intensity": 0.68,          # match_score 정규화
    "cause_context": ["novel_npc", "safe", "low_energy_cost"],
    "body_state_snapshot": {    # 생성 시점의 Tier 0 상태
        "energy": 72,
        "stress": 18
    }
}
```

**Tier 2로**: spreading_activation_boost 전달 (관련 청크 활성화)
**Tier 3로**: 자아 서사 업데이트 트리거, 감정 이력 기록

---

### Tier 2: Cognitive Control Layer (ACT-R 기반)

**목적**: 기억 접근, 행동 규칙 선택, 실행

#### 2-A. Declarative Memory (감정 연동 활성화)

**ACT-R 활성화 공식 확장**:
```
A_i = ln(Σ_j t_j^(-d)) + Σ_k W_k × S_ik + ε + emotion_boost_i
```

**emotion_boost 계산**:
```
emotion_boost_i = γ × similarity(current_emotion.concept, chunk_i.emotion_tags)
```
- 두려운 상태 → 위협 관련 청크 활성화 증폭
- 기쁜 상태 → 사회적/긍정 청크 우선 접근
- 인간의 기분 일치 기억 효과(mood-congruent memory)를 모델링

**청크 구조**:
```json
{
  "id": "chunk_001",
  "type": "person",
  "slots": {
    "name": "민지",
    "relationship": "친구",
    "trust_level": 0.8
  },
  "activation": 4.2,
  "emotion_tags": ["safety", "social_positive"],
  "last_accessed": 1234567890,
  "access_count": 15
}
```

**검색 시간 (ACT-R 공식 유지)**:
```
RT = F × e^(-A_i)
```
활성화 낮은 청크 → 떠오르는 데 시간 걸림 / 임계값 미달 시 검색 실패

#### 2-B. Production System (EFE 기반 선택)

**규칙 선택 공식**:
```
EFE(rule_k) = efe_base + allostatic_cost - goal_bonus + buffer_modifier

allostatic_cost = Σ_i Δneed_i(rule_k)    # 규칙 실행 시 신체 예산 소모 예측

buffer_modifier = -0.05 × align_count + 0.05 × conflict_count
    align_count   : declarative buffer 청크의 emotion_tags 중 rule.emotion_alignment_tags와 겹치는 수
    conflict_count: declarative buffer 청크의 emotion_tags 중 rule.emotion_conflict_tags와 겹치는 수
```
- 기억의 **내용**이 규칙 선택에 직접 영향을 줌: 두려운 기억이 활성화되면 flee의 EFE 감소, 안전한 기억이 활성화되면 flee의 EFE 증가
- 기억 활성화(activation)와 기억 내용(slots/tags) 두 경로로 의사결정에 연결됨

**예시 Production Rules** (emotion_alignment/conflict_tags 포함):
```
IF   goal = "social_connection" AND social_satiation < 40
THEN action = "approach_familiar_npc"
EFE  = 낮음 (예측 가능, 사회적 욕구 해소)
alignment_tags = [safety, social_positive]    # 친구 기억 → EFE 더 낮아짐

IF   safety < 30 AND threat_detected
THEN action = "flee"
EFE  = 낮음 (생존 예측 정확도 높음)
alignment_tags = [fear, anxiety, threat]      # 위협 기억 → EFE 더 낮아짐
conflict_tags  = [safety, social_positive]    # 안전 기억 → EFE 높아짐 (저항)

IF   curiosity_intensity > 0.6 AND energy > 50
THEN action = "explore_novel_object"
EFE  = 중간 (정보 획득, 약간의 에너지 소모)
alignment_tags = [curiosity, surprise]
```

**action_effects 공유 테이블**:
```
# EFE 예측(비용 계산)과 실제 Tier 0 환류(폐쇄 루프)에 동일 테이블 사용
action_effects = {
  "도망치기":              { energy: -10, stress: -15, safety: +10 },
  "휴식 취하기":           { energy: +15, stress: -10, arousal: -10 },
  "친숙한 NPC에게 다가가기": { energy: -5,  social_satiation: +20 },
  "새로운 대상 탐색하기":   { energy: -8,  arousal: +10 },
}
```

#### 2-C. 모듈 & 버퍼 구조

| 버퍼 | 내용 | 용량 |
|---|---|---|
| Goal Buffer | 현재 활성 목표 (Tier 3에서 설정) | 1개 |
| Imaginal Buffer | 작업 기억 / 중간 처리 상태 | 1개 |
| Declarative Buffer | 현재 검색된 청크 | 1개 |
| Social Buffer | 대화 상대방 모델 청크 | 1개 |
| Emotion Buffer | 현재 emotion_instance | 1개 |

**버퍼 병목**: 각 버퍼는 동시에 1개 청크만 보유. 의사결정은 순차적. 인간의 주의 제한 반영.

---

### Tier 3: Self-Model Layer (자아 모델)

**목적**: 안정적 자아 정체성 유지, 다층 목표 관리, 메타인지, 사회 모델

#### 3-A. Multi-Level Goal Hierarchy

```
L0  생존 목표 (weight: 4.0)
    - energy_maintenance: energy > 40 유지
    - safety_maintenance: safety > 50 유지

L1  사회 목표 (weight: 2.5)
    - relationship_maintenance: 신뢰 관계 유지
    - belonging: social_satiation > 30 유지

L2  정체성 목표 (weight: 1.5)
    - value_expression: 핵심 가치관에 부합하는 행동
    - self_esteem: 자기 효능감 유지

L3  성장 목표 (weight: 1.0)
    - competence_growth: 새로운 능력 획득
    - meaning_pursuit: 의미 있는 경험 추구
```

**우선순위 동적 조정**:
```
effective_weight(L_n) = base_weight(L_n) × urgency_multiplier(L_n)

urgency_multiplier(L0) = max(1, (50 - energy) / 10)   # 에너지 낮을수록 L0 급해짐
urgency_multiplier(L2) = 1 / (1 + recent_success_rate) # 실패 시 정체성 목표 강해짐
```

#### 3-B. Narrative Self (내러티브 자아)

**자기 서사 구조**:
```json
{
  "identity_chunks": [
    {"claim": "나는 호기심이 많다", "evidence_count": 23, "confidence": 0.82},
    {"claim": "나는 위험을 피하는 편이다", "evidence_count": 15, "confidence": 0.71}
  ],
  "episode_buffer": [
    {"event": "novel_npc_encountered", "emotion": "curiosity", "outcome": "positive", "timestamp": ...},
    ...
  ],
  "narrative_coherence": 0.74   # 새 경험이 기존 서사와 일치하는 정도
}
```

**업데이트 시간 척도 분리**:
```
매 step: episode_buffer 기록 (맥락 축적)
N step마다 (기본 N=10): identity_chunks confidence 갱신 + narrative_coherence 갱신
```
- 에피소드는 빠르게 쌓이지만 **정체성은 천천히 굳는다** — 인간의 성격 변화 속도 반영
- `tier3_identity_update_interval` config 값으로 조정 가능

**서사 일관성 검사**:
- 새 경험이 identity_chunk와 충돌 → narrative_coherence 하락 → 정체성 불안 감정 생성
- 일관된 경험 누적 → narrative_coherence 상승 → 자기 효능감 강화

#### 3-C. Metacognitive Monitor

```
prediction_accuracy_history = deque(maxlen=50)   # 최근 50스텝

self_efficacy = moving_average(goal_achievement_rate, window=20)

# valence에 장기적 영향 (Tier 1로 피드백)
chronic_valence_offset = tanh(self_efficacy - 0.5) × 0.3
```

기분(mood) = 단기 emotion_instance가 아닌, 메타인지 모니터의 만성적 신호

#### 3-D. Social Model (Theory of Mind 기초)

각 타인 에이전트에 대해 별도 청크 유지:
```json
{
  "agent_id": "npc_A",
  "predicted_emotion": "curious",
  "predicted_intent": "approach",
  "relationship_strength": 0.7,
  "trust": 0.8,
  "interaction_history_summary": "..."
}
```

**공감 메커니즘**:
```
if relationship_strength > 0.6:
    my_social_satiation += 0.1 × other_agent_wellbeing_estimate
    my_stress += 0.05 × other_agent_distress_estimate
```

타인의 고통이 자신의 Tier 0에 약하게 반영됨 → 진정한 공감의 계산적 근거

---

### Tier 4: Expression Layer

**목적**: 내부 상태를 언어와 행동으로 표현. 의사결정자가 아님.

**구현 구조**: `ExpressionLayer` 인터페이스를 통해 교체 가능한 플러그인 방식
```
ExpressionLayer (인터페이스)
  └── TemplateExpressionLayer   기본값. LLM 없이 템플릿 문장 생성. 즉시 반환.
  └── LLMExpressionLayer        Anthropic API 호출. api_key 설정으로 활성화.
  └── (확장 가능: 로컬 LLM, 다른 API 등)
```

**실행 흐름**: `step()` (동기)와 분리된 `express()` (비동기)
```
step(event) → 의사결정 완료 (동기, 항상 실행)
    ↓ 선택적
express()   → Tier 4 언어 표현 생성 (비동기, 필요할 때만 호출)
```
- 의사결정과 표현 생성이 분리되어 LLM 지연이 게임 루프에 영향 없음

**APECSEngine → Tier 4 입력 컨텍스트** (`buildExpressionContext()` 출력):
```json
{
  "character_name": "Aiden",
  "current_emotion": {
    "concept": "curiosity",
    "valence": 0.42,
    "arousal": 0.61,
    "intensity": 0.68
  },
  "selected_action": "새로운 대상 탐색하기",
  "active_goal": "성장과 탐색",
  "narrative_context": "나는 호기심이 많다, 나는 위험을 피하는 편이다",
  "body_state": {"energy": 72, "stress": 18, "arousal": 65},
  "event_context": "새로운 자극",
  "step": 42
}
```
- `narrative_context`: confidence > 0.55인 identity_claim들을 자동 수집
- `social_context`: Social Model (Phase 3) 완성 후 추가 예정

**역할**:
1. 결정된 행동을 자연어로 표현
2. 감정을 언어적으로 정교화 (감정 과립성: "기쁘다" vs "설레다" vs "뿌듯하다")
3. **Confabulation**: 내부에서 이미 결정된 이유를 사후에 언어화
4. 사회적 맥락에 맞는 표현 조정

**제약**: 이 계층에서 action을 변경할 수 없음. Tier 2의 selected_action을 표현할 뿐.

---

## 5. 계층 간 데이터 흐름

```
환경 이벤트
    ↓
[Tier 0] 신체 변수 업데이트 → core_affect (valence_raw, arousal_raw)  ← 동기
    ↓
[Tier 1] prediction_error + core_affect → emotion_instance             ← 동기
    |                                         ↓
    |                              emotion_boost → [Tier 2]
    ↓
[Tier 3] active_goal 계산 → Goal Buffer → [Tier 2]                     ← 동기
    ↓
[Tier 2] 기억 검색 + EFE 계산 → selected_action                        ← 동기
    |      (buffer_modifier: declarative 청크 emotion_tags ↔ rule 정렬)
    ↓
[Tier 0] action_effects 자동 환류 ← selected_action                    ← 동기 (폐쇄 루프)
    |      (auto_apply_action_effects=true 시: 행동의 somatic 효과 즉시 반영)
    ↓
[Tier 3] self-model 업데이트 (서사, 메타인지)                           ← 동기
    |      - episode_buffer: 매 step 기록
    |      - identity_chunks·narrative_coherence: N step마다 갱신 (기본 N=10)
    ↓
── step() 완료. 이후 선택적으로 ──────────────────────────────────────
    ↓
[buildExpressionContext()] Tier 0~3 상태 → 구조화된 컨텍스트
    ↓
[Tier 4] ExpressionLayer.generate(ctx) → 언어 표현 출력               ← 비동기
    ↓
환경 변화 → 다음 사이클
```

**피드백 루프**:
- Tier 3 metacognitive monitor → chronic_valence_offset → Tier 1 (기분 효과)
- Tier 1 emotion_instance → emotion_boost → Tier 2 기억 검색 (기분 일치 기억)
- Tier 0 need_entropy 변화 → 목표 우선순위 → Tier 3 → Tier 2 Goal Buffer

---

## 6. 구현 로드맵

### Phase 1: 감정 있는 의사결정 (MVP) ✅ 완료
- [x] Tier 0: 5개 변수 + setpoint + need_entropy (setpoint 방향 회복 포함)
- [x] Tier 1: valence/arousal 계산 + 10개 감정 개념 매칭 (cosine sim + context overlap)
- [x] Tier 2: 청크 메모리 (ACT-R 활성화 공식) + Production Rules (EFE 근사)
- [x] Tier 4: ExpressionLayer 플러그인 구조 + TemplateExpressionLayer / LLMExpressionLayer
- 검증: "배고프고 위험한 NPC는 어떻게 행동하는가?" → flee/rest 규칙 선택 확인

### Phase 2: 자아 형성 ✅ 완료
- [x] Tier 3: 다층 목표 계층 (L0~L3 urgency 동적 가중치) + 내러티브 자아 (episode_buffer, identity_chunks)
- [x] Tier 1: Active Inference Core — 이산 근사 구현 (`valence = -Δentropy`, `arousal = state.arousal/100`)
  - 미완: 예측 오차(prediction_error) 기반 완전한 베이즈 업데이트는 Phase 2.5로 이월
- [x] Tier 2: emotion_boost 활성화 연동 (concept_map 기반 태그 overlap)
- [x] Tier 3: Metacognitive Monitor + self_efficacy → chronic_valence_offset → Tier 1 피드백
- [x] **폐쇄 루프 피드백**: selected_action의 action_effects → Tier 0 자동 환류 (`auto_apply_action_effects`)
- [x] **기억-규칙 정서 연동**: declarative buffer 청크 emotion_tags ↔ rule의 alignment/conflict_tags → EFE buffer_modifier
- [x] **시간 척도 분리**: episode 기록(매 step) vs identity_chunks 갱신(N step마다) 분리 (`tier3_identity_update_interval`)
- 검증: "동일 자극, 다른 내부 상태 → 다른 감정 구성 확인"

### Phase 3: 정체성과 사회성
- [ ] Tier 3: Social Model 완성 (Theory of Mind — 현재 Social Buffer 미구현)
  - 현재 `buildExpressionContext()`의 `social_context` 필드도 미완성
- [ ] Tier 1: 감정 개념 경험적 업데이트 (personal_weight 학습)
- [ ] Tier 1: Active Inference 완전 구현 — 예측 모델 유지 + 진짜 prediction_error 계산
- 검증: "장기 에피소드 후 자기 서사 일관성 + 타인 공감 반응"

---

## 7. 이론적 근거 매핑

| 설계 요소 | 이론적 근거 | 논문/출처 |
|---|---|---|
| Tier 0 신체 예산 | Allostasis | Barrett 2017, Kleckner et al. 2017 |
| valence = 신뢰도 변화 | Deep Active Inference | Hesp et al. 2021 |
| Need = 퍼져있는 놀라움 | Active Inference + Needs | Bosulu et al. 2024 |
| 감정 개념 라이브러리 | Theory of Constructed Emotion | Barrett 2017, Tsurumaki et al. 2024 |
| 청크 활성화 공식 | ACT-R | Anderson et al. |
| emotion_boost | Mood-congruent memory | ACT-R + TCE 통합 |
| Confabulation | Predictive brain | 인공자아 연구.md |
| 다층 목표 계층 | 매슬로우 + Active Inference | Bosulu et al. 2024 |
| 메타인지 → 기분 | Metacognitive confidence | Hesp et al. 2021 |
| 공감 메커니즘 | Social allostasis | Kleckner et al. 2017 |

---

## 8. 핵심 설계 원칙 요약

1. **감정이 먼저, 언어는 나중**: LLM은 해석자일 뿐, 결정자가 아님
2. **신체 예산이 모든 동기의 근원**: 외부 보상 없이 내부 필요에서 행동이 나옴
3. **감정은 구성된다**: 동일 신호 + 다른 개념 라이브러리 → 다른 감정 (개성 반영)
4. **기억은 감정에 물들어 있다**: emotion_boost로 기분 일치 기억 효과 구현
5. **자아는 서사의 일관성**: 정체성 = 에피소드의 패턴, 고정된 본질이 아님
6. **ACT-R + TCE = 충돌이 아니라 보완**: Active Inference로 통합
