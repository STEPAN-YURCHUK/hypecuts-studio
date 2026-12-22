export type CrSubmitResult = {
    /** Скриншот диалога после нажатия (для разбора, если CR повёл себя странно). */
    screenshot: string;
    /** Текст диалога/тоста после сабмита. */
    message: string;
};
