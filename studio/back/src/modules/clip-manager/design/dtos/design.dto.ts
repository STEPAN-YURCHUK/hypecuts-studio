import { IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateDesignDto {
    @IsString({ message: 'is_string' })
    @MinLength(2, { message: 'min_length' })
    @MaxLength(80, { message: 'max_length' })
    name: string;

    /** С какого дизайна скопировать. */
    @IsOptional()
    @IsInt({ message: 'is_int' })
    fromId?: number;
}

export class UpdateDesignDto {
    @IsOptional()
    @IsString({ message: 'is_string' })
    @MinLength(2, { message: 'min_length' })
    @MaxLength(80, { message: 'max_length' })
    name?: string;

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(500, { message: 'max_length' })
    description?: string | null;

    @IsOptional()
    @IsObject({ message: 'is_object' })
    spec?: Record<string, any>;
}

export class DesignChatDto {
    @IsString({ message: 'is_string' })
    @MinLength(2, { message: 'min_length' })
    @MaxLength(1000, { message: 'max_length' })
    message: string;

    /** Текущий черновик редактора — от него и правим. */
    @IsOptional()
    @IsObject({ message: 'is_object' })
    spec?: Record<string, any>;
}

export class DesignPreviewDto {
    @IsObject({ message: 'is_object' })
    spec: Record<string, any>;

    @IsOptional()
    @IsInt({ message: 'is_int' })
    clipId?: number;
}

export class DesignDefaultDto {
    @IsIn(['webcam', 'no_webcam'], { message: 'is_in' })
    kind: 'webcam' | 'no_webcam';
}
