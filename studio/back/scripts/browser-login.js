/**
 * Разовый вход в Content Rewards для автоматического сабмита.
 * Открывает настоящий Chrome с отдельным профилем studio/.browser-profile — войди через Google
 * (аккаунт HypeCuts) и просто закрой окно. Профиль потом использует бэк (headless).
 *
 *   npm run browser:login                    # Content Rewards
 *   npm run browser:login -- instagram       # Instagram (просмотры Reels для аналитики)
 */
const { chromium } = require('playwright');
const { join } = require('path');

(async () => {
    const profile = join(__dirname, '..', '..', '.browser-profile');
    const context = await chromium.launchPersistentContext(profile, {
        channel: 'chrome',
        headless: false,
        viewport: null,
        // Google не пускает «управляемый автоматикой» браузер — убираем этот флаг
        ignoreDefaultArgs: ['--enable-automation'],
        args: ['--disable-blink-features=AutomationControlled'],
    });
    const page = context.pages()[0] || (await context.newPage());
    const target = process.argv[2] || 'contentrewards';
    if (target === 'instagram') {
        await page.goto('https://www.instagram.com/accounts/login/');
        console.log('Войди в Instagram аккаунтом @hypecuts.gg. Когда откроется лента — закрой окно.');
    } else {
        await page.goto('https://contentrewards.com/c/campaigns/db285bc6-9a06-43ff-ae4b-4b5ebf149b8b');
        console.log('Нажми Sign in → Google (HypeCuts). Когда увидишь себя залогиненным — закрой окно.');
    }
    // На macOS закрытие окна не завершает Chrome — ждём, пока не останется ни одной вкладки, и закрываем сами
    await new Promise((resolve) => {
        context.on('close', resolve);
        const timer = setInterval(async () => {
            if (context.pages().length === 0) {
                clearInterval(timer);
                await context.close().catch(() => undefined);
            }
        }, 1500);
    });
    console.log('Профиль сохранён:', profile);
})();
