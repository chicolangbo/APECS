// ============================================================
//  APECS NPC 설정 파일 — 이 파일을 직접 편집하세요
//  브라우저에서 index.html을 열면 변경 사항이 자동 반영됩니다
// ============================================================

const NPC_CONFIG = {

  // ──────────────────────────────────────
  //  캐릭터 기본 설정
  // ──────────────────────────────────────
  character: {
    name: "Aiden",
    description: "호기심 많고 안전을 중시하는 NPC",
  },

  // ──────────────────────────────────────
  //  Tier 0: 신체 예산 (Somatic Layer)
  //
  //  initial  : 게임 시작 시 초기값 (0~100)
  //  setpoint : 항상성 목표값 — 이 값에 가까울수록 편안함
  //  decay    : 매 스텝 setpoint 방향으로 자연 회복되는 양
  //             (0이면 회복 없음, 값이 클수록 빠르게 안정됨)
  // ──────────────────────────────────────
  somatic: {
    energy: { initial: 70, setpoint: 70, decay: 0.5 },
    arousal: { initial: 50, setpoint: 50, decay: 0.3 },
    stress: { initial: 20, setpoint: 20, decay: 0.4 },
    social_satiation: { initial: 60, setpoint: 60, decay: 0.2 },
    safety: { initial: 80, setpoint: 80, decay: 0.1 },
  },

  // ──────────────────────────────────────
  //  Tier 1: 감정 개념 라이브러리 (Emotion Concept Library)
  //
  //  concept        : 감정 이름
  //  valence        : 쾌/불쾌 (-1.0 ~ +1.0)
  //  arousal        : 각성 수준 (0.0 ~ 1.0)
  //  context        : 이 감정이 활성화되는 맥락 키워드
  //  personal_weight: 이 NPC가 해당 감정을 얼마나 잘 느끼는가
  //                   (1.0 = 보통, 1.5 = 민감, 0.5 = 둔감)
  // ──────────────────────────────────────
  emotion_concepts: [
    {
      concept: "joy",
      valence: 0.8, arousal: 0.6,
      context: ["goal_achieved", "social_positive"],
      personal_weight: 1.0,
    },
    {
      concept: "sadness",
      valence: -0.6, arousal: 0.2,
      context: ["loss", "separation"],
      personal_weight: 1.0,
    },
    {
      concept: "fear",
      valence: -0.7, arousal: 0.9,
      context: ["threat", "uncertainty"],
      personal_weight: 1.0,
    },
    {
      concept: "anger",
      valence: -0.5, arousal: 0.9,
      context: ["obstacle", "injustice"],
      personal_weight: 0.8,
    },
    {
      concept: "curiosity",
      valence: 0.4, arousal: 0.6,
      context: ["novel", "safe", "unexpected"],
      personal_weight: 1.2,   // 이 NPC는 호기심이 강함
    },
    {
      concept: "disgust",
      valence: -0.6, arousal: 0.5,
      context: ["violation", "contamination"],
      personal_weight: 0.9,
    },
    {
      concept: "surprise",
      valence: 0.0, arousal: 0.9,
      context: ["unexpected"],
      personal_weight: 1.0,
    },
    {
      concept: "contentment",
      valence: 0.6, arousal: 0.2,
      context: ["need_satisfied", "safe"],
      personal_weight: 1.1,
    },
    {
      concept: "anxiety",
      valence: -0.5, arousal: 0.7,
      context: ["uncertain_threat", "uncertainty"],
      personal_weight: 1.0,
    },
    {
      concept: "pride",
      valence: 0.7, arousal: 0.5,
      context: ["self_achievement", "goal_achieved"],
      personal_weight: 1.0,
    },
  ],

  // ──────────────────────────────────────
  //  Tier 2: Production Rules (행동 규칙)
  //
  //  condition : 규칙이 적용될 내부 상태 조건
  //    - {변수}_below / {변수}_above : Tier 0 somatic 변수 임계값
  //    - curiosity_above : Tier 1 감정 intensity 임계값
  //  action    : 선택 시 수행할 행동 이름
  //  efe_base  : Expected Free Energy 기본값 (낮을수록 우선 선택됨)
  //              생존 규칙 < 회복 규칙 < 사교 규칙 < 탐색 규칙
  // ──────────────────────────────────────
  production_rules: [
    {
      id: "flee",
      condition: { safety_below: 30, stress_above: 60 },
      action: "도망치기",
      efe_base: 0.2,
      // 두려운 기억이 버퍼에 있으면 flee가 더 자연스러움 (EFE 감소)
      // 안전·사회 기억이 버퍼에 있으면 flee에 저항 (EFE 증가)
      emotion_alignment_tags: ["fear", "anxiety", "threat"],
      emotion_conflict_tags:  ["safety", "social_positive", "contentment"],
    },
    {
      id: "rest",
      condition: { energy_below: 40 },
      action: "휴식 취하기",
      efe_base: 0.3,
      emotion_alignment_tags: ["contentment", "safety"],
      emotion_conflict_tags:  ["fear", "anxiety"],
    },
    {
      id: "socialize",
      condition: { social_satiation_below: 40 },
      action: "친숙한 NPC에게 다가가기",
      efe_base: 0.4,
      emotion_alignment_tags: ["safety", "social_positive"],
      emotion_conflict_tags:  ["fear", "threat"],
    },
    {
      id: "explore",
      condition: { curiosity_above: 0.5, energy_above: 50 },
      action: "새로운 대상 탐색하기",
      efe_base: 0.5,
      emotion_alignment_tags: ["curiosity", "surprise"],
      emotion_conflict_tags:  ["anxiety", "fear"],
    },
    {
      id: "idle",
      condition: {},   // 항상 true (fallback)
      action: "대기하기",
      efe_base: 0.9,
      emotion_alignment_tags: [],
      emotion_conflict_tags:  [],
    },
  ],

  // ──────────────────────────────────────
  //  Tier 2: 초기 선언적 기억 청크
  //
  //  slots          : 청크가 담고 있는 구체적 정보
  //  emotion_tags   : 이 청크와 연결된 감정 키워드
  //                   (현재 감정과 일치할수록 activation 부스트)
  //  activation     : 초기 활성화 값 (높을수록 빨리 떠오름)
  // ──────────────────────────────────────
  initial_chunks: [
    {
      id: "chunk_001",
      type: "person",
      slots: { name: "민지", relationship: "친구", trust_level: 0.8 },
      emotion_tags: ["safety", "social_positive"],
      activation: 4.2,
    },
    {
      id: "chunk_002",
      type: "place",
      slots: { name: "휴식처", safety: "high", energy_restore: true },
      emotion_tags: ["contentment", "safety"],
      activation: 3.1,
    },
    {
      id: "chunk_003",
      type: "event",
      slots: { name: "이전 위협 사건", outcome: "survived" },
      emotion_tags: ["fear", "anxiety"],
      activation: 2.5,
    },
    {
      id: "chunk_004",
      type: "object",
      slots: { name: "미지의 상자", status: "unexplored" },
      emotion_tags: ["curiosity", "surprise"],
      activation: 2.0,
    },
  ],

  // ──────────────────────────────────────
  //  Tier 3: 목표 계층 가중치
  //
  //  L0 (생존) > L1 (사회) > L2 (정체성) > L3 (성장)
  //  값이 클수록 해당 목표가 더 자주 활성화됨
  // ──────────────────────────────────────
  goal_weights: {
    L0_survival: 4.0,
    L1_social: 2.5,
    L2_identity: 1.5,
    L3_growth: 1.0,
  },

  // ──────────────────────────────────────
  //  Tier 3: 초기 내러티브 자아 (정체성 주장)
  //
  //  claim          : "나는 ~한 존재다" 형태의 자기 서사
  //  evidence_count : 이를 뒷받침하는 경험 횟수
  //  confidence     : 확신도 (0.0~1.0)
  // ──────────────────────────────────────
  identity_claims: [
    { claim: "나는 호기심이 많다", evidence_count: 10, confidence: 0.75 },
    { claim: "나는 위험을 피하는 편이다", evidence_count: 8, confidence: 0.65 },
    { claim: "나는 사람들과 있을 때 편안하다", evidence_count: 5, confidence: 0.55 },
  ],

  // ──────────────────────────────────────
  //  시뮬레이션 설정
  //
  //  auto_step_interval_ms          : 자동 스텝 간격 (밀리초)
  //  decay_per_step                 : 매 스텝 somatic decay 적용 여부
  //  auto_apply_action_effects      : 선택된 행동의 somatic 효과를 즉시 Tier 0에 환류
  //                                   (true = 폐쇄 루프 / false = 환경이 수동 제공)
  //  tier3_identity_update_interval : identity_chunks 갱신 주기 (N step마다 1회)
  //                                   에피소드 기록은 매 step 유지됨
  // ──────────────────────────────────────
  simulation: {
    auto_step_interval_ms: 1000,
    decay_per_step: true,
    auto_apply_action_effects: true,
    tier3_identity_update_interval: 10,
  },

  // ──────────────────────────────────────
  //  Tier 4: Expression Layer 설정
  //
  //  mode : "template" — LLM 없이 템플릿 문장 생성 (기본값, 즉시 실행)
  //       : "llm"      — Anthropic API 호출 (api_key 필수)
  //
  //  llm 옵션 (mode: "llm" 일 때만 사용):
  //    api_key     : Anthropic API 키 ("sk-ant-..." 형식)
  //    model       : 사용할 모델 ID
  //                  빠르고 저렴한 모델 추천: "claude-haiku-4-5-20251001"
  //                  고품질 모델:             "claude-sonnet-4-6"
  //    max_tokens  : 표현 최대 토큰 수
  //    system_prompt: null → 기본 한국어 프롬프트 사용
  //                   문자열 → 직접 지정 (영어 NPC 등)
  //
  //  주의: api_key를 코드에 직접 넣는 것은 프로토타입 전용입니다.
  //        실제 서비스에는 백엔드 프록시를 사용하세요.
  // ──────────────────────────────────────
  expression: {
    mode: "template",   // "template" | "llm"
    llm: {
      api_key: "",
      model: "claude-haiku-4-5-20251001",
      max_tokens: 150,
      system_prompt: null,
    },
  },
};
