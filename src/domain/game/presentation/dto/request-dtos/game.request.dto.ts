import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsJanggiBoard } from '../../../../../common/validators/janggi-board.validator.js';
import { PointDto } from '../../../../engine/presentation/dto/request-dtos/engine.request.dto.js';

const SIDES = ['cho', 'han'];
const KINDS = [
  'general',
  'guard',
  'elephant',
  'horse',
  'chariot',
  'cannon',
  'soldier',
];
const BOARD_SCHEMA = {
  type: 'array',
  items: { type: 'array', items: { type: 'object', nullable: true } },
} as const;

export class PieceDto {
  @ApiProperty({ enum: SIDES })
  @IsIn(SIDES)
  side: 'cho' | 'han';

  @ApiProperty({ enum: KINDS })
  @IsIn(KINDS)
  kind:
    | 'general'
    | 'guard'
    | 'elephant'
    | 'horse'
    | 'chariot'
    | 'cannon'
    | 'soldier';
}

export class MoveDto {
  @ApiProperty({ type: PointDto })
  @ValidateNested()
  @Type(() => PointDto)
  from: PointDto;

  @ApiProperty({ type: PointDto })
  @ValidateNested()
  @Type(() => PointDto)
  to: PointDto;

  @ApiProperty({ description: '움직인 기물', type: PieceDto })
  @ValidateNested()
  @Type(() => PieceDto)
  piece: PieceDto;

  @ApiPropertyOptional({
    description: '잡은 기물 (없으면 null)',
    type: PieceDto,
    nullable: true,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => PieceDto)
  captured: PieceDto | null;
}

export class TimeControlDto {
  @ApiProperty({ description: '한 쪽당 본시간(초)', type: Number })
  @IsInt()
  @Min(1)
  @Max(7200)
  mainSeconds: number;

  @ApiProperty({ description: '초읽기 한 번당 시간(초)', type: Number })
  @IsInt()
  @Min(1)
  @Max(600)
  byoyomiSeconds: number;

  @ApiProperty({ description: '초읽기 횟수', type: Number })
  @IsInt()
  @Min(1)
  @Max(20)
  byoyomiPeriods: number;
}

export class SetupsDto {
  @ApiProperty({
    description: '초의 상차림',
    enum: ['MSSM', 'MSMS', 'SMMS', 'SMSM'],
  })
  @IsIn(['MSSM', 'MSMS', 'SMMS', 'SMSM'])
  cho: 'MSSM' | 'MSMS' | 'SMMS' | 'SMSM';

  @ApiProperty({
    description: '한의 상차림',
    enum: ['MSSM', 'MSMS', 'SMMS', 'SMSM'],
  })
  @IsIn(['MSSM', 'MSMS', 'SMMS', 'SMSM'])
  han: 'MSSM' | 'MSMS' | 'SMMS' | 'SMSM';
}

export class PlayerDto {
  @ApiProperty({ enum: SIDES })
  @IsIn(SIDES)
  side: 'cho' | 'han';

  @ApiProperty({
    description: '대국자 유형 (사람 · 엔진)',
    enum: ['human', 'engine'],
  })
  @IsIn(['human', 'engine'])
  type: 'human' | 'engine';

  @ApiProperty({ description: '표시 이름', type: String })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name: string;
}

export class PlayersDto {
  @ApiProperty({ type: PlayerDto })
  @ValidateNested()
  @Type(() => PlayerDto)
  cho: PlayerDto;

  @ApiProperty({ type: PlayerDto })
  @ValidateNested()
  @Type(() => PlayerDto)
  han: PlayerDto;
}

export class ClockDto {
  @ApiProperty({ description: '남은 본시간(ms)', type: Number })
  @IsInt()
  @Min(0)
  @Max(7_200_000)
  mainMs: number;

  @ApiProperty({
    description: '지금 초읽기 한 번에서 남은 시간(ms)',
    type: Number,
  })
  @IsInt()
  @Min(0)
  @Max(600_000)
  periodMs: number;

  @ApiProperty({ description: '남은 초읽기 횟수', type: Number })
  @IsInt()
  @Min(0)
  @Max(20)
  periodsLeft: number;
}

export class ClocksDto {
  @ApiProperty({ type: ClockDto })
  @ValidateNested()
  @Type(() => ClockDto)
  cho: ClockDto;

  @ApiProperty({ type: ClockDto })
  @ValidateNested()
  @Type(() => ClockDto)
  han: ClockDto;
}

export class ResultDto {
  @ApiProperty({ description: '승리한 진영 (무승부는 없음)', enum: SIDES })
  @IsIn(SIDES)
  winner: 'cho' | 'han';

  @ApiProperty({
    description:
      '종료 사유: checkmate(외통) · resign(기권) · timeout(시간패) · score(점수로 승부: 어느 한 쪽 10점 이하 · 200수) · pass(점수가 뒤진 채 한수쉼을 해서 패배)',
    enum: ['checkmate', 'resign', 'timeout', 'score', 'pass'],
  })
  @IsIn(['checkmate', 'resign', 'timeout', 'score', 'pass'])
  reason: 'checkmate' | 'resign' | 'timeout' | 'score' | 'pass';
}

/** 대국 저장 요청 - 프론트의 Game 도메인 타입(version 2)과 같은 모양 */
export class SaveGameDto {
  @ApiProperty({ description: '데이터 형식 버전', enum: [2] })
  @IsIn([2])
  version: 2;

  @ApiProperty({ description: '대국을 시작한 시각(ms)', type: Number })
  @IsInt()
  @Min(0)
  createdAt: number;

  @ApiProperty({ description: '마지막으로 바뀐 시각(ms)', type: Number })
  @IsInt()
  @Min(0)
  updatedAt: number;

  @ApiProperty({ enum: ['playing', 'finished'] })
  @IsIn(['playing', 'finished'])
  status: 'playing' | 'finished';

  @ApiProperty({
    enum: ['beginner', 'novice', 'intermediate', 'advanced', 'master'],
  })
  @IsIn(['beginner', 'novice', 'intermediate', 'advanced', 'master'])
  level: 'beginner' | 'novice' | 'intermediate' | 'advanced' | 'master';

  @ApiProperty({ type: TimeControlDto })
  @ValidateNested()
  @Type(() => TimeControlDto)
  timeControl: TimeControlDto;

  @ApiProperty({ type: SetupsDto })
  @ValidateNested()
  @Type(() => SetupsDto)
  setups: SetupsDto;

  @ApiProperty({ type: PlayersDto })
  @ValidateNested()
  @Type(() => PlayersDto)
  players: PlayersDto;

  @ApiProperty({
    description:
      '첫 수를 두기 전의 보드 (상차림에서 만들어지는 보드와 같아야 함)',
    ...BOARD_SCHEMA,
  })
  @IsJanggiBoard()
  initialBoard: any;

  @ApiProperty({
    description: '현재 보드 (수순을 재생한 결과와 같아야 함)',
    ...BOARD_SCHEMA,
  })
  @IsJanggiBoard()
  board: any;

  @ApiProperty({ description: '지금 둘 차례', enum: SIDES })
  @IsIn(SIDES)
  turn: 'cho' | 'han';

  @ApiProperty({
    description: '수순 (초가 먼저). 한수쉼은 장의 칸에서 제자리 수',
    type: [MoveDto],
  })
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => MoveDto)
  moves: MoveDto[];

  @ApiProperty({ type: ClocksDto })
  @ValidateNested()
  @Type(() => ClocksDto)
  clocks: ClocksDto;

  @ApiPropertyOptional({
    description: '결과 (진행 중이면 null)',
    type: ResultDto,
    nullable: true,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ResultDto)
  result: ResultDto | null;
}

export class GameListQuery {
  @ApiPropertyOptional({
    description: '상태로 거르기',
    enum: ['playing', 'finished'],
  })
  @IsOptional()
  @IsIn(['playing', 'finished'])
  status?: 'playing' | 'finished';

  @ApiPropertyOptional({
    description: '가져올 개수 (기본 50, 최대 100)',
    type: Number,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ description: '건너뛸 개수 (기본 0)', type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}
