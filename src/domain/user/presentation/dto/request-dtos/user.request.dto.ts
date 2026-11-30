import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';

export class UpdateSettingsDto {
  @ApiPropertyOptional({ description: '소리', type: Boolean })
  @IsOptional()
  @IsBoolean()
  sound?: boolean;

  @ApiPropertyOptional({ description: '기물 표기', enum: ['hanja', 'hangul'] })
  @IsOptional()
  @IsIn(['hanja', 'hangul'])
  pieceStyle?: 'hanja' | 'hangul';

  @ApiPropertyOptional({ description: '보드 테마', enum: ['wood', 'paper'] })
  @IsOptional()
  @IsIn(['wood', 'paper'])
  boardTheme?: 'wood' | 'paper';

  @ApiPropertyOptional({ description: '이동 힌트', type: Boolean })
  @IsOptional()
  @IsBoolean()
  moveHints?: boolean;
}
