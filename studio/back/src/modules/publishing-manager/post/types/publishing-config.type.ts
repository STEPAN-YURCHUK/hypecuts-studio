export type PublishingConfig = {
    /** draft — Posty создаёт черновики (ничего не уходит в соцсети), schedule — боевой режим. */
    mode: 'draft' | 'schedule';
    /** Слоты раньше этого момента не занимаем (там ручное расписание Posty). */
    notBefore: Date;
};
