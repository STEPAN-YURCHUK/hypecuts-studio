import { IsIn } from 'class-validator';

export class UpdateGuardianSettingsDto {
    /** auto — чинит сам; notify — только сообщает. */
    @IsIn(['auto', 'notify'], { message: 'is_in' })
    mode: 'auto' | 'notify';
}
