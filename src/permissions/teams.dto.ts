import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TEAM_GRANTABLE_SCOPES } from '@app/permissions/scopes.js';
import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreateTeamDto {
  @ApiProperty({ maxLength: 160 })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['report:read'],
    enum: TEAM_GRANTABLE_SCOPES as unknown as string[],
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @IsIn(TEAM_GRANTABLE_SCOPES, { each: true })
  scopes?: string[];
}

export class UpdateTeamDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @IsIn(TEAM_GRANTABLE_SCOPES, { each: true })
  scopes?: string[];
}

export class SetTeamMembersDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  userIds!: string[];
}
