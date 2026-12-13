import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional,
  IsString, Length, Matches, Max, Min, ValidateNested,
} from 'class-validator';

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class SlaTargetDto {
  @IsIn(['P1', 'P2', 'P3', 'P4'])
  priorityCode: 'P1' | 'P2' | 'P3' | 'P4';

  @IsInt()
  @Min(1)
  responseMinutes: number;

  @IsInt()
  @Min(1)
  resolutionMinutes: number;

  @IsOptional()
  @IsBoolean()
  calendarHours?: boolean;
}

export class SlaPolicyDto {
  @IsString()
  @Length(1, 100)
  name: string;

  @IsString()
  @Length(1, 64)
  timeZone: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  businessDays: number[];

  @Matches(HM, { message: 'businessStart must be HH:mm' })
  businessStart: string;

  @Matches(HM, { message: 'businessEnd must be HH:mm' })
  businessEnd: string;

  @IsOptional()
  @IsArray()
  @IsDateString({ strict: true }, { each: true })
  holidays?: string[];

  @IsArray()
  @ArrayMinSize(4)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => SlaTargetDto)
  targets: SlaTargetDto[];
}
