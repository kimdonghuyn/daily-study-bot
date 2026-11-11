export const TYPE_SEQUENCE = ['concept', 'problem', 'interview'];

// 이력서에 쓴 문장을 면접에서 직접 설명할 수 있게 만드는 커리큘럼.
// 순서는 면접에서 깊게 파일 가능성이 높은 것부터. context는 질문을 내 경험에 붙이기 위한 힌트다.
export const CATEGORIES = [
  {
    category: '🔒 트랜잭션 · 격리',
    skill: 'db',
    context: '학습 진도 API에서 과정 행을 FOR UPDATE로 잠갔는데도 같은 차시를 두 창에서 열면 진도 행이 중복 INSERT되어 500이 났다. 원인은 잠금 전에 일반 조회를 해서 REPEATABLE READ 스냅숏이 먼저 찍힌 것이었고, 쓰기 트랜잭션의 첫 SQL을 잠금으로 바꿔 고쳤다. 쓰기 서비스는 별도 빈으로 분리했다.',
    topics: [
      '트랜잭션 격리 수준 4단계 — 각각 무엇을 막나',
      'MVCC와 스냅숏 — REPEATABLE READ는 언제 사진을 찍나',
      '일반 조회 vs 잠금 조회(FOR UPDATE) — 왜 읽는 데이터가 다른가',
      '@Transactional 프록시 — 같은 클래스 안 호출이 무시되는 이유',
      '@Transactional 전파 — REQUIRED, REQUIRES_NEW, NOT_SUPPORTED',
    ],
  },
  {
    category: '🚰 커넥션 풀',
    skill: 'db',
    context: '동시 10명만 학습을 시작해도 전원이 30초 대기 후 실패했다. 트랜잭션 밖(NOT_SUPPORTED)에서 한 JPA 조회가 메서드 끝까지 커넥션을 쥐고, 안쪽 쓰기 트랜잭션이 하나를 더 요청해 요청당 2개가 되면서 풀(10개)이 고갈됐다. 조회를 짧은 readOnly 트랜잭션으로 옮겨 고쳤고, 이후 풀을 10에서 40으로 바꿔 3,000명 p95가 6.04초에서 0.14초가 됐다.',
    topics: [
      '커넥션 풀은 왜 필요한가 — HikariCP 기본 동작',
      '커넥션 풀 고갈 — 요청 하나가 커넥션 두 개를 쥐면 생기는 일',
      '풀 크기는 어떻게 정하나 — DB 최대 연결 수와의 관계',
      'OSIV와 커넥션 점유 시간',
    ],
  },
  {
    category: '🧷 락 · 데드락 · 멱등성',
    skill: 'db',
    context: '잠금 순서를 과정, 영상, 수강, 진도로 통일했고 진도 저장은 요청 순번으로 멱등하게 만들었다. 데드락(1213)은 최대 2회 재시도로 받았다가, 첫 재생에서 교착이 계속 나와 SHOW ENGINE INNODB STATUS로 "없는 진도 행을 FOR UPDATE로 읽을 때 잡히는 갭 락"이 원인임을 확정하고 그 잠금 읽기를 제거했다 (교착 61건에서 0건).',
    topics: [
      '비관적 락 vs 낙관적 락 — 언제 무엇을 쓰나',
      'InnoDB 레코드 락, 갭 락, 넥스트키 락',
      '데드락 — 발생 조건과 잠금 순서 통일',
      '데드락 재시도 vs 원인 제거 — InnoDB 상태 출력 읽기',
      '멱등성 — 같은 요청이 두 번 와도 결과가 같게',
      '유니크 제약을 마지막 방어선으로 쓰기',
    ],
  },
  {
    category: '📈 부하 테스트 · 병목',
    skill: 'cs',
    context: 'k6로 동시 사용자를 100명에서 5,000명까지 단계별로 올려 측정했다 (56만 건 실패 0). CPU에 여유가 있는데 처리량이 초당 400~500건에서 평평해져 커넥션 풀을 의심했다. 측정은 개발 PC 한 대에서 했다.',
    topics: [
      'p50, p95, p99 — 평균 대신 백분위를 보는 이유',
      'k6 기본 — 가상 사용자, 단계적 증가, 임계값',
      '병목 찾기 — CPU 여유가 있는데 처리량이 평평하면',
    ],
  },
  {
    category: '🔑 인증 · 보안',
    skill: 'spring',
    context: '관리자와 사용자 토큰을 JWT audience로 분리했다. 리프레시 토큰 로테이션의 재사용 감지가 단위 테스트는 통과했지만 실제로는 동작하지 않던 것을 고쳤다. 401 자동 갱신에서 네트워크 순단과 서버의 거절을 구분했다. 이전 회사에서는 Spring Security로 어드민 종류별 권한을 분리했다.',
    topics: [
      'JWT 구조와 검증 — audience는 왜 나누나',
      '리프레시 토큰 로테이션과 재사용 감지',
      'Spring Security 필터 체인과 권한 분리',
    ],
  },
  {
    category: '📨 메시징 · 시스템 연계',
    skill: 'kafka',
    context: '망분리 환경에서 내부망과 외부망이 REST로만 통했고, 각 망 안에서 Outbox 테이블과 RabbitMQ로 이벤트를 발행했다. 외부망은 누적값을 보내는데 내부망은 받은 값을 더해서 학습횟수가 계속 올랐다. 포인트 미지급은 upsert에 인정시간 갱신이 빠진 것과, 세션 없는 수신 API에 적립 트리거(AOP)가 없던 것이 원인이었다. 이전 회사에서는 WebSocket과 Kafka로 실시간 접속 현황을 만들었다.',
    topics: [
      'Outbox 패턴 — 왜 테이블을 거쳐 발행하나',
      'RabbitMQ 기본 — 익스체인지, 큐, ack, 재시도와 DLQ',
      'Kafka 기본 — 토픽, 파티션, 컨슈머 그룹',
      'RabbitMQ vs Kafka — 언제 무엇을 쓰나',
      '누적값 vs 증분값 — 시스템 사이 데이터 계약',
      'upsert와 GREATEST 병합 — 중복과 순서 뒤바뀜에 안전하게',
      'Spring AOP와 세션 의존 — 세션 없는 진입점에서 깨지는 것',
      'WebSocket 기본 — HTTP와 차이, 서버가 여러 대일 때',
    ],
  },
  {
    category: '📦 캐시 · 배치',
    skill: 'db',
    context: '이력서 기술 스택에 Redis와 Spring Batch를 적었다. 면접에서 "어느 프로젝트에서 무엇에 썼나"를 한 문장으로 답할 수 있어야 한다.',
    topics: [
      'Redis는 언제 쓰나 — 캐시, 세션, 분산 락',
      'Spring Batch 기본 — Job, Step, Chunk',
    ],
  },
  {
    category: '🏗️ 아키텍처',
    skill: 'msa',
    context: '개인 프로젝트 AI LMS를 모듈러 모놀리스 8모듈로 만들고 ArchUnit으로 의존 방향을 강제했다. Kafka 대신 PostgreSQL의 FOR UPDATE SKIP LOCKED로 잡 큐를 만들었고, AI 서비스 호출은 서킷브레이커로 감쌌다. e-commerce 프로젝트는 DDD와 헥사고날 구조로 9개 도메인을 나눴다.',
    topics: [
      '모듈러 모놀리스 vs MSA',
      'ArchUnit — 의존 방향을 빌드에서 강제하기',
      'SKIP LOCKED로 만드는 DB 잡 큐',
      '서킷브레이커 — 닫힘, 열림, 반열림',
      '헥사고날 아키텍처 — 포트와 어댑터',
      'DDD 기초 — 애그리거트와 도메인 경계',
    ],
  },
  {
    category: '🩺 운영',
    skill: 'aws',
    context: '부하 테스트는 했지만 운영 모니터링과 알람은 붙이지 못했다. 면접에서 "운영에 들어가면 무엇부터 보겠나"를 물을 수 있다.',
    topics: [
      '운영 모니터링 기초 — 무엇에 알람을 거나',
    ],
  },
];

export const TOPIC_POOL = CATEGORIES.flatMap(c => c.topics);

export const CYCLE_LENGTH = TOPIC_POOL.length * TYPE_SEQUENCE.length;

export const CURRICULUM = CATEGORIES.map(({ category, topics }) => ({ category, topics }));

export const CURRICULUM_SKILL = Object.fromEntries(
  CATEGORIES.flatMap(c => c.topics.map(t => [t, c.skill]))
);

export const TOPIC_CONTEXT = Object.fromEntries(
  CATEGORIES.flatMap(c => c.topics.map(t => [t, c.context]))
);
