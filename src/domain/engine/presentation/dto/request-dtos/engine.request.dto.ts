import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsJanggiBoard } from '../../../../../common/validators/janggi-board.validator.js';

const BOARD_DESCRIPTION =
  '10행 x 9열 보드. board[rank][file] 이고 rank 0 은 한의 뒷줄, rank 9 는 초의 뒷줄입니다. 칸은 null 또는 { side: "cho"|"han", kind: "general"|"guard"|"elephant"|"horse"|"chariot"|"cannon"|"soldier" }.';

export class PointDto {
  @ApiProperty({ description: '줄 (0~8, 왼쪽→오른쪽)', type: Number })
  @IsInt()
  @Min(0)
  @Max(8)
  file: number;

  @ApiProperty({ description: '행 (0~9, 위→아래)', type: Number })
  @IsInt()
  @Min(0)
  @Max(9)
  rank: number;
}

export class MoveHistoryDto {
  @ApiProperty({ description: '처음 보드', type: 'array', items: { type: 'array' } })
  @IsJanggiBoard()
  initialBoard: any;

  @ApiProperty({
    description: '지금까지 둔 수 (한수쉼은 from 과 to 가 같음)',
    type: 'array',
  })
  @IsArray()
  @ArrayMaxSize(400)
  @ValidateNested({ each: true })
  @Type(() => MoveDto)
  moves: MoveDto[];
}

export class MoveDto {
  @ValidateNested()
  @Type(() => PointDto)
  from: PointDto;

  @ValidateNested()
  @Type(() => PointDto)
  to: PointDto;
}

export class PositionDto {
  @ApiProperty({
    description: BOARD_DESCRIPTION,
    type: 'array',
    items: { type: 'array', items: { type: 'object', nullable: true } },
  })
  @IsJanggiBoard()
  board: any;

  @ApiProperty({ description: '둘 차례', enum: ['cho', 'han'] })
  @IsIn(['cho', 'han'])
  turn: 'cho' | 'han';

  @ApiPropertyOptional({
    description:
      '직전 수가 한수쉼이었는지 (점수가 뒤진 쪽이 한수쉼을 하면 패배하는 규칙 판정에 필요, 기본 false)',
    type: Boolean,
  })
  @IsOptional()
  @IsBoolean()
  lastMovePassed?: boolean;

  @ApiPropertyOptional({
    description:
      '지금까지 둔 수(한수쉼 포함, 기본 0). 200수에 도달하면 점수로 승부가 갈려서 판정에 필요',
    type: Number,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(200)
  moveCount?: number;

  @ApiPropertyOptional({
    description:
      '처음 보드와 지금까지의 수순. 같은 국면을 4번째로 만드는 수와 왕복수(같은 칸에 3번째로 들어가는 왕복)를 막는 규칙 판정에 필요합니다. 생략하면 반복 제한 없이 판정합니다.',
    type: MoveHistoryDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => MoveHistoryDto)
  history?: MoveHistoryDto;
}

export class BestMoveDto {
  @ApiProperty({ description: '국면', type: PositionDto })
  @ValidateNested()
  @Type(() => PositionDto)
  position: PositionDto;

  @ApiProperty({
    description: '난이도',
    enum: ['beginner', 'novice', 'intermediate', 'advanced', 'master'],
  })
  @IsIn(['beginner', 'novice', 'intermediate', 'advanced', 'master'])
  level: 'beginner' | 'novice' | 'intermediate' | 'advanced' | 'master';
}

export class LegalMovesDto extends PositionDto {
  @ApiPropertyOptional({
    description:
      '이 칸의 기물이 갈 수 있는 칸만 (생략하면 둘 차례인 쪽의 모든 합법 수)',
    type: PointDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => PointDto)
  from?: PointDto;
}
