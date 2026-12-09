export enum ResultReasonEnum {
  CHECKMATE = 'CHECKMATE', // 외통 (장을 잡음)
  RESIGN = 'RESIGN', // 기권
  TIMEOUT = 'TIMEOUT', // 시간패 (초읽기 소진)
  SCORE = 'SCORE', // 점수로 승부 (10점 이하가 된 뒤 한 수씩 더 둠 · 200수 도달)
  PASS = 'PASS', // 점수가 뒤진 채 한수쉼을 해서 패배
}
