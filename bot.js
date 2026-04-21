require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');
const fs = require("fs");
const schedule = require('node-schedule');
const { DateTime } = require('luxon');

const bot = new Telegraf(process.env.BOT_TOKEN);

const userTimers = {};
const userSchedules = {};
const userTimezones = {}; // Храним часовые пояса пользователей

// Функция для планирования следующего сообщения в цикле
function scheduleNextMessage(chatId, currentMessageNumber) {
    const nextMessageNumber = currentMessageNumber === 10 ? 1 : currentMessageNumber + 1;
    const messages = {
        1: message1,
        2: message2,
        3: message3,
        4: message4,
        5: message5,
        6: message6,
        7: message7,
        8: message8,
        9: message9,
        10: message10
    };
    
    // Интервалы между сообщениями (в часах)
    const intervals = {
        1: 0.5,  // message1 -> message2: 30 минут
        2: 1,    // message2 -> message3: 1 час
        3: 2,    // message3 -> message4: 2 часа
        4: 2,    // message4 -> message5: 2 часа
        5: 3,    // message5 -> message6: 3 часа
        6: 1,    // message6 -> message7: 1 час
        7: 2,    // message7 -> message8: 2 часа
        8: 3,    // message8 -> message9: 3 часа
        9: 3,    // message9 -> message10: 3 часа
        10: 3    // message10 -> message1: 3 часа (зацикливание)
    };
    
    const interval = intervals[currentMessageNumber] * 60 * 60 * 1000; // в миллисекундах
    const nextMessage = messages[nextMessageNumber];
    
    if (nextMessage) {
        const timerId = setTimeout(() => {
            console.log(`[${chatId}] Отправка message${nextMessageNumber} (цикл) в ${new Date().toISOString()}`);
            nextMessage(chatId);
        }, interval);
        
        // Сохраняем таймер для возможности отмены (используем chatId для цикличных таймеров)
        const cycleTimersKey = `cycle_${chatId}`;
        if (!userTimers[cycleTimersKey]) {
            userTimers[cycleTimersKey] = [];
        }
        userTimers[cycleTimersKey].push(timerId);
        
        console.log(`[${chatId}] Запланировано message${nextMessageNumber} через ${intervals[currentMessageNumber]} часа(ов) (цикл)`);
    }
}

function loadUsers() {
    try {
        const data = fs.readFileSync('users.json', 'utf8');
        return JSON.parse(data);
    } catch (err) {
        if (err.code === 'ENOENT') {
            return [];
        } else {
            throw err;
        }
    }
}

function saveUsers(users) {
    fs.writeFileSync('users.json', JSON.stringify(users), 'utf8');
}

// Загрузка часовых поясов пользователей
function loadUserTimezones() {
    try {
        const data = fs.readFileSync('user-timezones.json', 'utf8');
        return JSON.parse(data);
    } catch (err) {
        if (err.code === 'ENOENT') {
            return {};
        } else {
            throw err;
        }
    }
}

// Сохранение часовых поясов пользователей
function saveUserTimezones(timezones) {
    fs.writeFileSync('user-timezones.json', JSON.stringify(timezones), 'utf8');
}

// Определение часового пояса пользователя
function getUserTimezone(user) {
    // Загружаем сохраненные часовые пояса
    const savedTimezones = loadUserTimezones();
    
    // Если у пользователя уже есть сохраненный часовой пояс, используем его
    if (savedTimezones[user.id]) {
        return savedTimezones[user.id];
    }
    
    // Определяем часовой пояс по языку пользователя
    const languageCode = user.language_code || 'ru';
    
    // Маппинг языков на часовые пояса
    const languageToTimezone = {
        'ru': 'Europe/Moscow',      // Россия
        'uk': 'Europe/Kiev',        // Украина
        'be': 'Europe/Minsk',        // Беларусь
        'kz': 'Asia/Almaty',        // Казахстан
        'uz': 'Asia/Tashkent',      // Узбекистан
        'en': 'America/New_York',    // США (восточное побережье)
        'de': 'Europe/Berlin',      // Германия
        'fr': 'Europe/Paris',       // Франция
        'es': 'Europe/Madrid',      // Испания
        'it': 'Europe/Rome',        // Италия
        'tr': 'Europe/Istanbul',    // Турция
        'pl': 'Europe/Warsaw',      // Польша
    };
    
    // Используем часовой пояс по языку или дефолтный (Москва)
    const timezone = languageToTimezone[languageCode] || 'Europe/Moscow';
    
    // Сохраняем часовой пояс пользователя
    savedTimezones[user.id] = timezone;
    saveUserTimezones(savedTimezones);
    
    return timezone;
}

// Получение времени в часовом поясе пользователя
function getUserLocalTime(userId, daysOffset = 0, hour = 10, minute = 0) {
    const savedTimezones = loadUserTimezones();
    const timezone = savedTimezones[userId] || 'Europe/Moscow';
    
    // Получаем текущее время в часовом поясе пользователя
    let userTime = DateTime.now().setZone(timezone);
    
    // Добавляем смещение дней
    if (daysOffset > 0) {
        userTime = userTime.plus({ days: daysOffset });
    }
    
    // Устанавливаем нужное время
    userTime = userTime.set({ hour: hour, minute: minute, second: 0, millisecond: 0 });
    
    // Проверяем, не прошло ли уже это время
    const now = DateTime.now().setZone(timezone);
    if (userTime <= now) {
        // Если время уже прошло, планируем на следующий день в то же время
        console.log(`[${userId}] Время ${userTime.toISO()} уже прошло, переносим на следующий день`);
        userTime = userTime.plus({ days: 1 });
    }
    
    // Конвертируем в UTC для node-schedule
    return userTime.toJSDate();
}

bot.use((ctx, next) => {
    const userId = ctx.from.id;
    const users = loadUsers();
    if (!users.includes(userId)) {
        users.push(userId);
        saveUsers(users);
    }
    
    // Определяем и сохраняем часовой пояс пользователя при первом обращении
    if (ctx.from) {
        const timezone = getUserTimezone(ctx.from);
        userTimezones[userId] = timezone;
    }
    
    return next();
});

const ADMIN_ID = 7992110490; // Замените на ваш реальный Telegram ID

bot.command('stats', (ctx) => {
    if (ctx.from.id === ADMIN_ID) {
        const users = loadUsers();
        ctx.reply(`Количество пользователей: ${users.length}`);
    } else {
        ctx.reply('У вас нет прав для выполнения этой команды.');
    }
});

bot.command('broadcast', (ctx) => {
    if (ctx.from.id === ADMIN_ID) {
        const message = ctx.message.text.split(' ').slice(1).join(' ');
        if (message) {
            const users = loadUsers();
            console.log(`Список пользователей: ${users}`);
            if (users.length === 0) {
                ctx.reply('Список пользователей пуст. Рассылка не выполнена.');
                return;
            }
            users.forEach((userId, index) => {
                setTimeout(() => {
                    bot.telegram.sendMessage(userId, message).then(() => {
                        console.log(`Сообщение отправлено пользователю ${userId}`);
                    }).catch(err => {
                        console.error(`Ошибка для ${userId}: ${err}`);
                    });
                }, index * 100);
            });
            ctx.reply('Сообщение отправлено всем пользователям.');
        } else {
            ctx.reply('Пожалуйста, укажите сообщение для рассылки.');
        }
    } else {
        ctx.reply('У вас нет прав для выполнения этой команды.');
    }
});

// Диагностика: логируем входящие апдейты, чтобы понять, доходит ли /start до процесса
bot.use(async (ctx, next) => {
    try {
        const updateType = ctx.updateType || 'unknown';
        const fromId = ctx.from?.id || 'no-from';
        const chatId = ctx.chat?.id || 'no-chat';
        const text = ctx.message?.text || '';
        console.log(`[UPDATE] type=${updateType} from=${fromId} chat=${chatId} text="${text}"`);
    } catch (e) {
        console.error('Ошибка логирования апдейта:', e.message);
    }
    return next();
});

bot.start(start);

async function start(ctx) {
    const userId = ctx.from.id;
    const chatId = ctx.chat.id;

    const button = Markup.inlineKeyboard([
        [Markup.button.url('РЕГИСТРАЦИЯ ↗️', 'https://clck.ru/3RGfzn')]
    ]);

    const text =
        `Здравствуйте!\n` +
        `Спасибо за отклик на вакансию "Подработка курьером с ежедневными выплатами"\n\n` +
        `Для начала работы пройди короткую регистрацию по ссылке: <b>clck.ru/3RGfzn</b>\n\n` +
        `<b>Или нажмите кнопку ниже</b> 👇`;

    await ctx.reply(text, {
        ...button,
        parse_mode: 'HTML'
    });

    // Очищаем старые таймеры и задачи, если они есть
    if (userTimers[userId]) {
        // Если это массив таймеров (из цикла), очищаем все
        if (Array.isArray(userTimers[userId])) {
            userTimers[userId].forEach(timer => clearTimeout(timer));
        } else {
            clearTimeout(userTimers[userId]);
        }
        delete userTimers[userId];
    }
    // Очищаем цикличные таймеры
    const cycleTimersKey = `cycle_${chatId}`;
    if (userTimers[cycleTimersKey]) {
        userTimers[cycleTimersKey].forEach(timer => clearTimeout(timer));
        delete userTimers[cycleTimersKey];
    }
    if (userSchedules[userId]) {
        userSchedules[userId].forEach(job => job.cancel());
        delete userSchedules[userId];
    }

    // Получаем часовой пояс пользователя
    const userTimezone = getUserTimezone(ctx.from);
    console.log(`[${userId}] Часовой пояс пользователя: ${userTimezone}`);

    userSchedules[userId] = [];
    const now = new Date(); // Текущее время для проверок

    // Через 30 минут после /start отправляем первое сообщение
    // После этого цикл будет работать автоматически через scheduleNextMessage
    userTimers[userId] = setTimeout(() => {
        console.log(`[${userId}] Отправка message1 в ${new Date().toISOString()}`);
        message1(chatId);
    }, 30 * 60 * 1000);
}

// Сообщение 1: через 30 минут
async function message1(chatId) {
    const button = Markup.inlineKeyboard([
        [Markup.button.url('АКТИВАЦИЯ ↗️', 'https://clck.ru/3RGfzn')]
    ]);

    const text =
        `К сожалению не смогли до вас дозвониться.\n\n` +
        `Чтобы начать подрабатывать курьером пройдите короткую регистрацию по ссылке ниже: clck.ru/3RGfzn\n\n` +
        `<b>Или нажмите кнопку ниже 👇</b>`;

    try {
        await bot.telegram.sendMessage(chatId, text, {
            ...button,
            parse_mode: 'HTML'
        });
        // Планируем следующее сообщение (message2)
        scheduleNextMessage(chatId, 1);
    } catch (err) {
        // Обрабатываем ошибки: 403 - бот заблокирован, не критично
        if (err.response && err.response.error_code === 403) {
            console.log(`[${chatId}] Пользователь заблокировал бота, пропускаем отправку message1 и останавливаем цикл`);
            return; // Не планируем следующее сообщение если пользователь заблокировал бота
        } else {
            console.error(`[${chatId}] Ошибка отправки message1:`, err.message);
        }
    }
}

// Сообщение 2: через 3 часа после первого (с картинкой)
async function message2(chatId) {
    const text =
        `<b>При активации акаунта Вы получите</b> 💫\n` +
        `Ежедневные выплаты\n` +
        `Приоритет на заказы\n` +
        `Свободный граффик\n\n` +
        `<b>А также:</b>\n` +
        `Скидка на еду и обеды\n` +
        `Зону отдыха\n` +
        `Гарантированный доход, даже без заказов\n` +
        `Другие скидки от парнеров\n\n` +
        `<b>Активироваться тут:</b> clck.ru/3RGfzn`;

    try {
        // Проверяем наличие файла photo.png
        if (fs.existsSync('./photo.png')) {
            await bot.telegram.sendPhoto(chatId, { source: fs.createReadStream('./photo.png') }, {
                caption: text,
                parse_mode: 'HTML'
            });
            // Планируем следующее сообщение (message3) после успешной отправки фото
            scheduleNextMessage(chatId, 2);
        } else {
            // Если файла нет, отправляем просто текст
            await bot.telegram.sendMessage(chatId, text, {
                parse_mode: 'HTML'
            });
            // Планируем следующее сообщение (message3) после успешной отправки текста
            scheduleNextMessage(chatId, 2);
        }
    } catch (err) {
        // Обрабатываем ошибки: 403 - бот заблокирован, не критично
        if (err.response && err.response.error_code === 403) {
            console.log(`[${chatId}] Пользователь заблокировал бота, пропускаем отправку message2 и останавливаем цикл`);
            return; // Выходим, не планируем следующее сообщение
        }
        console.error(`[${chatId}] Ошибка отправки фото в message2:`, err.message);
        // Пытаемся отправить текст если фото не удалось отправить
        try {
            await bot.telegram.sendMessage(chatId, text, {
                parse_mode: 'HTML'
            });
            // Планируем следующее сообщение (message3) после успешной отправки текста
            scheduleNextMessage(chatId, 2);
        } catch (textErr) {
            if (textErr.response && textErr.response.error_code === 403) {
                console.log(`[${chatId}] Пользователь заблокировал бота, пропускаем отправку message2 (текст) и останавливаем цикл`);
                return; // Не планируем следующее сообщение
            } else {
                console.error(`[${chatId}] Ошибка отправки текста message2:`, textErr.message);
            }
        }
    }
}

// Сообщение 3: на следующий день в 10:00
async function message3(chatId) {
    const text =
        `<b>Требуются курьеры в новый сервис доставки</b>\n` +
        `<b>Регистрируйтесь, выходите на смену и получите бонус!</b>\n\n` +
        `<b>Пройти регистрацию нужно здесь:</b> clck.ru/3RGfzn\n\n` +
        `<b>Условия:</b>\n` +
        `💳 Оплата 250-600 руб/час (до 165 000 руб/мес), <b>Ежедневные выплаты!</b>\n` +
        `🚫 <b>САМОЗАНЯТОСТЬ НЕ НУЖНА</b>\n` +
        `🌍 <b>Гражданство любое</b>\n` +
        `🏡 Работа с привязкой к Вашему району\n` +
        `🔰 Гарантированная оплата за время, даже если нет заказов\n` +
        `<b>Бонусы до 10к за друзей!</b>\n\n` +
        `❌ Нет штрафов за опоздания\n` +
        `☎️ Телефонная поддержка на заказах\n` +
        `✔️ Возможность совместительства с учебой или другой работой. Заказы есть круглосуточно\n` +
        `👥 Опыт работы не важен. За Вами будет закреплен наставник\n\n` +
        `☎️ <b>Есть вопросы, оставь заявку тут, и тебе позвонят:</b> clck.ru/3RGfzn`;

    try {
        await bot.telegram.sendMessage(chatId, text, {
            parse_mode: 'HTML'
        });
        // Планируем следующее сообщение (message4)
        scheduleNextMessage(chatId, 3);
    } catch (err) {
        if (err.response && err.response.error_code === 403) {
            console.log(`[${chatId}] Пользователь заблокировал бота, пропускаем отправку message3 и останавливаем цикл`);
            return; // Не планируем следующее сообщение если пользователь заблокировал бота
        } else {
            console.error(`[${chatId}] Ошибка отправки message3:`, err.message);
        }
    }
}

// Сообщение 4: в 16:00 того же дня
async function message4(chatId) {
    const button = Markup.inlineKeyboard([
        [Markup.button.url('АКТИВАЦИЯ ↗️', 'https://clck.ru/3RGfzn')]
    ]);

    const text =
        `<b>Потребность постоянно меняется! Мест становится все меньше, а стоимость каждого заказа растет.</b>\n\n` +
        `Не упусти возможность стать партнером и закрепить место  за собой!`;

    try {
        await bot.telegram.sendMessage(chatId, text, {
            ...button,
            parse_mode: 'HTML'
        });
        // Планируем следующее сообщение (message5)
        scheduleNextMessage(chatId, 4);
    } catch (err) {
        if (err.response && err.response.error_code === 403) {
            console.log(`[${chatId}] Пользователь заблокировал бота, пропускаем отправку message4 и останавливаем цикл`);
            return; // Не планируем следующее сообщение если пользователь заблокировал бота
        } else {
            console.error(`[${chatId}] Ошибка отправки message4:`, err.message);
        }
    }
}

// Сообщение 5: в 19:00 того же дня
async function message5(chatId) {
    const button = Markup.inlineKeyboard([
        [Markup.button.url('АКТИВАЦИЯ ↗️', 'https://clck.ru/3RGfzn')]
    ]);

    const text =
        `К сожалению не смогли до вас дозвониться.\n\n` +
        `Чтобы начать подрабатывать курьером пройдите короткую регистрацию по ссылке ниже: clck.ru/3RGfzn\n\n` +
        `<b>Или нажмите кнопку ниже</b> 👇`;

    try {
        await bot.telegram.sendMessage(chatId, text, {
            ...button,
            parse_mode: 'HTML'
        });
        // Планируем следующее сообщение (message6)
        scheduleNextMessage(chatId, 5);
    } catch (err) {
        if (err.response && err.response.error_code === 403) {
            console.log(`[${chatId}] Пользователь заблокировал бота, пропускаем отправку message5 и останавливаем цикл`);
            return; // Не планируем следующее сообщение если пользователь заблокировал бота
        } else {
            console.error(`[${chatId}] Ошибка отправки message5:`, err.message);
        }
    }
}

// Сообщение 6: на следующий день в 10:00 (день 3)
async function message6(chatId) {
    const text =
        `<b>Требуются курьеры. Выходи на смены!</b>\n\n` +
        `СМЗ не нужно\n` +
        `Гражданство любое\n` +
        `Гарантированный доход\n` +
        `Работа в твоем районе\n\n` +
        `Регистрация: clck.ru/3RGfzn`;

    try {
        await bot.telegram.sendMessage(chatId, text, {
            parse_mode: 'HTML'
        });
        // Планируем следующее сообщение (message7)
        scheduleNextMessage(chatId, 6);
    } catch (err) {
        if (err.response && err.response.error_code === 403) {
            console.log(`[${chatId}] Пользователь заблокировал бота, пропускаем отправку message6 и останавливаем цикл`);
            return; // Не планируем следующее сообщение если пользователь заблокировал бота
        } else {
            console.error(`[${chatId}] Ошибка отправки message6:`, err.message);
        }
    }
}

// Сообщение 7: в 20:00 того же дня (день 3) - с картинкой
async function message7(chatId) {
    const button = Markup.inlineKeyboard([
        [Markup.button.url('АКТИВАЦИЯ ↗️', 'https://clck.ru/3RGfzn')]
    ]);

    const text =
        `<b>Присоединятся к команде прямо сейчас!</b>\n\n` +
        `Заказы горят и ждут твоего выхода.\n\n` +
        `Получи доступ к приложению по ссылке ниже: clck.ru/3RGfzn`;

    try {
        if (fs.existsSync('./photo.png')) {
            await bot.telegram.sendPhoto(chatId, { source: fs.createReadStream('./photo.png') }, {
                caption: text,
                parse_mode: 'HTML',
                ...button
            });
            // Планируем следующее сообщение (message8) после успешной отправки фото
            scheduleNextMessage(chatId, 7);
        } else {
            await bot.telegram.sendMessage(chatId, text, {
                ...button,
                parse_mode: 'HTML'
            });
            // Планируем следующее сообщение (message8) после успешной отправки текста
            scheduleNextMessage(chatId, 7);
        }
    } catch (err) {
        if (err.response && err.response.error_code === 403) {
            console.log(`[${chatId}] Пользователь заблокировал бота, пропускаем отправку message7 и останавливаем цикл`);
            return; // Не планируем следующее сообщение
        }
        console.error(`[${chatId}] Ошибка отправки фото в message7:`, err.message);
        try {
            await bot.telegram.sendMessage(chatId, text, {
                ...button,
                parse_mode: 'HTML'
            });
            // Планируем следующее сообщение (message8) после успешной отправки текста
            scheduleNextMessage(chatId, 7);
        } catch (textErr) {
            if (textErr.response && textErr.response.error_code === 403) {
                console.log(`[${chatId}] Пользователь заблокировал бота, пропускаем отправку message7 (текст) и останавливаем цикл`);
                return; // Не планируем следующее сообщение
            } else {
                console.error(`[${chatId}] Ошибка отправки текста message7:`, textErr.message);
            }
        }
    }
}

// Сообщение 8: на следующий день в 10:00 (день 4)
async function message8(chatId) {
    const text =
        `💫 <b>При активации акаунта Вы получите:</b>\n` +
        `Ежедневные выплаты\n` +
        `Приоритет на заказы\n` +
        `Свободный граффик\n\n` +
        `<b>А также:</b>\n` +
        `Скидка на еду и обеды\n` +
        `Зону отдыха\n` +
        `Гарантированный доход, даже без заказов\n` +
        `Другие скидки от парнеров\n\n` +
        `<b>Активироваться тут:</b> clck.ru/3RGfzn`;

    try {
        await bot.telegram.sendMessage(chatId, text, {
            parse_mode: 'HTML'
        });
        // Планируем следующее сообщение (message9)
        scheduleNextMessage(chatId, 8);
    } catch (err) {
        if (err.response && err.response.error_code === 403) {
            console.log(`[${chatId}] Пользователь заблокировал бота, пропускаем отправку message8 и останавливаем цикл`);
            return; // Не планируем следующее сообщение если пользователь заблокировал бота
        } else {
            console.error(`[${chatId}] Ошибка отправки message8:`, err.message);
        }
    }
}

// Сообщение 9: на следующий день в 10:00 (день 5)
async function message9(chatId) {
    const text =
        `<b>Требуются курьеры в новый сервис доставки</b>\n` +
        `<b>Регистрируйтесь, выходите на смену и получите бонус!</b>\n\n` +
        `<b>Пройти регистрацию нужно здесь:</b> clck.ru/3RGfzn\n\n` +
        `<b>Условия:</b>\n` +
        `💳 Оплата 250-600 руб/час (до 165 000 руб/мес), <b>Ежедневные выплаты!</b>\n` +
        `🚫 <b>САМОЗАНЯТОСТЬ НЕ НУЖНА</b>\n` +
        `🌍 <b>Гражданство любое</b>\n` +
        `🏡 Работа с привязкой к Вашему району\n` +
        `🔰 Гарантированная оплата за время, даже если нет заказов\n` +
        `<b>Бонусы до 10к за друзей!</b>\n\n` +
        `❌ Нет штрафов за опоздания\n` +
        `☎️ Телефонная поддержка на заказах\n` +
        `✔️ Возможность совместительства с учебой или другой работой. Заказы есть круглосуточно\n` +
        `👥 Опыт работы не важен. За Вами будет закреплен наставник\n\n` +
        `☎️ <b>Есть вопросы, оставь заявку тут, и тебе позвонят:</b> clck.ru/3RGfzn`;

    try {
        await bot.telegram.sendMessage(chatId, text, {
            parse_mode: 'HTML'
        });
        // Планируем следующее сообщение (message10)
        scheduleNextMessage(chatId, 9);
    } catch (err) {
        if (err.response && err.response.error_code === 403) {
            console.log(`[${chatId}] Пользователь заблокировал бота, пропускаем отправку message9 и останавливаем цикл`);
            return; // Не планируем следующее сообщение если пользователь заблокировал бота
        } else {
            console.error(`[${chatId}] Ошибка отправки message9:`, err.message);
        }
    }
}

// Сообщение 10: на следующий день в 10:00 (день 6)
async function message10(chatId) {
    const button = Markup.inlineKeyboard([
        [Markup.button.url('АКТИВАЦИЯ ↗️', 'https://clck.ru/3RGfzn')]
    ]);

    const text =
        `К сожалению не смогли до вас дозвониться.\n\n` +
        `Чтобы начать подрабатывать курьером пройдите короткую регистрацию по ссылке ниже: clck.ru/3RGfzn\n` +
        `<b>Или нажмите кнопку ниже</b> 👇`;

    try {
        await bot.telegram.sendMessage(chatId, text, {
            ...button,
            parse_mode: 'HTML'
        });
        // Планируем следующее сообщение (message1 - зацикливание)
        scheduleNextMessage(chatId, 10);
    } catch (err) {
        if (err.response && err.response.error_code === 403) {
            console.log(`[${chatId}] Пользователь заблокировал бота, пропускаем отправку message10 и останавливаем цикл`);
            return; // Не планируем следующее сообщение если пользователь заблокировал бота
        } else {
            console.error(`[${chatId}] Ошибка отправки message10:`, err.message);
        }
    }
}

bot.catch((err, ctx) => {
    console.error('[BOT ERROR]', err?.message || err);
    if (ctx) {
        console.error('[BOT ERROR CONTEXT]', {
            updateType: ctx.updateType,
            fromId: ctx.from?.id,
            chatId: ctx.chat?.id
        });
    }
});

bot.launch()
    .then(() => {
        console.log('Бот запущен...');
        console.log('Polling активирован, ожидаю апдейты...');
    })
    .catch((e) => {
        console.error('Ошибка запуска бота:', e?.message || e);
    });

// Graceful stop
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
