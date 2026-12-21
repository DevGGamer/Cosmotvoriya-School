/**
 * Weak password check for new passwords (own change, admin create/edit). No external services:
 * a built-in list of the most common passwords and their base words, plus rules that catch what a
 * list can't (keyboard rows, sequences, repeated characters, the user's own login or name).
 * Generated passwords (resets, lead conversion) never go through here: they are random.
 */

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
/** Longest password accepted at login: room for passwords set before a limit existed. */
export const LOGIN_PASSWORD_MAX = 256;

export const WEAK_PASSWORD_MESSAGE =
  'Слишком простой пароль: его легко подобрать. Придумайте другой — например, 3–4 случайных слова';
export const PERSONAL_PASSWORD_MESSAGE = 'Пароль не должен содержать логин, имя или фамилию';

// Most common passwords and base words (lowercase). A password is weak if it is one of these,
// or one of these with digits/symbols tacked on the end ("password123", "qwerty2024!").
const COMMON = new Set(
  `
123456 1234567 12345678 123456789 1234567890 0123456789 654321 87654321 987654321 0987654321
111111 1111111 11111111 000000 00000000 121212 123123 123321 112233 102030 112233445566
123qwe qwe123 1q2w3e 1q2w3e4r 1q2w3e4r5t 1qaz2wsx 1qazxsw2 zaq12wsx zaq1xsw2 qazwsx qazwsxedc
qwerty qwertyu qwertyui qwertyuiop asdfgh asdfghjk asdfghjkl zxcvbn zxcvbnm qwaszx 1qaz2wsx3edc
password passw0rd p@ssw0rd p@ssword pass passwort pa55word password1 qwerty1 abc123 abcd1234
admin administrator root user guest login welcome default changeme secret letmein test tester
iloveyou loveyou love lovely sunshine princess dragon monkey master shadow superman batman
football baseball soccer hockey basketball starwars pokemon minecraft roblox fortnite gamer
trustno1 whatever freedom flower hello hellokitty killer michael jordan jennifer daniel thomas
charlie ginger summer winter autumn spring computer internet google yandex samsung iphone
nokia apple microsoft windows linux ubuntu android telegram vkontakte youtube tiktok
parol parolparol parol123 privet poka qwertyqwerty azerty zxcasdqwe asd123 zxc123 qwe321
marina natasha natali svetlana tatiana olga elena irina anna maria mariya alexander aleksandr
alexey sergey andrey dmitry maxim maksim ivan nikita artem vladimir mikhail pavel denis
roman igor oleg kirill yulia ekaterina kristina viktoria anastasia daria polina sofia alina
masha sasha dasha nastya katya kotik kotenok solnyshko zayka lubov lyubov rossiya russia moscow
moskva spartak zenit cska lokomotiv dinamo chelsea arsenal barcelona liverpool realmadrid
mustang ferrari porsche mercedes bmw audi toyota lada ladygaga matrix cheese chocolate
banana orange purple blue red green black white silver golden diamond angel angels devil
qwerty12 qwerty123 qwerty1234 qwerty12345 1qwerty 12qwaszx 1234qwer qwer1234 asdf1234 zxcv1234
aaaaaa aaaaaaaa abcdef abcdefg abcdefgh 666666 777777 888888 999999 555555 222222 333333 444444
131313 696969 7777777 88888888 99999999 159753 147258 147258369 789456 789456123 741852963
123654 123789 456789 13579 2468 24682468 1029384756 5201314 520520 31415926 3141592653
student school teacher shkola uchenik uchitel programmist programmer coder developer python
javascript java scratch unity kosmos kosmonavt cosmos space planet galaxy star zvezda
kosmotvoria kosmotvoriya cosmotvoria cosmotvoriya pixelverse gamecraft gamecraftcode
`
    .split(/\s+/)
    .filter(Boolean),
);

// Russian keyboard layout → the Latin key under the same finger: "йцукен" is "qwerty".
const RU_LAYOUT: Record<string, string> = Object.fromEntries(
  [...'йцукенгшщзхъфывапролджэячсмитьбю'].map((ch, i) => [ch, "qwertyuiop[]asdfghjkl;'zxcvbnm,."[i]]),
);
const toLatinKeys = (s: string) => [...s].map((c) => RU_LAYOUT[c] ?? c).join('');

// Russian words typed in Latin letters are covered by the list; Cyrillic spellings of a few
// classics are checked directly.
const COMMON_CYRILLIC = ['пароль', 'привет', 'любовь', 'солнышко', 'котик', 'наташа', 'марина', 'россия', 'москва', 'космотвория', 'админ'];

const KEYBOARD_ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1qaz2wsx3edc4rfv', 'qazwsxedcrfv', 'zaq1xsw2cde3'];

/** The password without what people tack on the end: "qwerty2024!" → "qwerty". */
const stripTail = (s: string) => s.replace(/[\d\p{P}\p{S}\s_]+$/u, '');

function isSequence(s: string): boolean {
  if (s.length < 4) return false;
  const codes = [...s].map((c) => c.codePointAt(0)!);
  const step = codes[1] - codes[0];
  if (Math.abs(step) !== 1) return false;
  return codes.every((c, i) => i === 0 || c - codes[i - 1] === step);
}

function onKeyboardRow(s: string): boolean {
  if (s.length < 4) return false;
  return KEYBOARD_ROWS.some((row) => row.includes(s) || [...row].reverse().join('').includes(s));
}

/**
 * Why this new password is too weak, or null if it is fine. `personal` = the account's login,
 * name, surname, email: a password built from them is the first thing an attacker tries.
 */
export function weakPasswordReason(password: string, personal: (string | null | undefined)[] = []): string | null {
  const p = password.normalize('NFKC').toLowerCase().trim();
  const latin = toLatinKeys(p);
  const forms = new Set([p, latin, stripTail(p), stripTail(latin)]);

  for (const f of forms) {
    if (!f) continue;
    if (COMMON.has(f)) return WEAK_PASSWORD_MESSAGE;
    if (isSequence(f) || onKeyboardRow(f)) return WEAK_PASSWORD_MESSAGE;
  }
  if (COMMON_CYRILLIC.some((w) => stripTail(p) === w || p === w)) return WEAK_PASSWORD_MESSAGE;
  // Few distinct characters: "aaaaaaaa", "abababab", "11112222".
  if (new Set(p).size < 4) return WEAK_PASSWORD_MESSAGE;
  // A short chunk repeated: "qwertyqwerty", "abcabcabc", "пароль" ×2.
  const unit = /^(.{1,6}?)\1+$/u.exec(p)?.[1];
  if (unit && (COMMON.has(unit) || isSequence(unit) || onKeyboardRow(toLatinKeys(unit)) || unit.length <= 3)) {
    return WEAK_PASSWORD_MESSAGE;
  }

  const words = personal
    .flatMap((v) => (v ? [v, v.split('@')[0]] : []))
    .map((v) => v.normalize('NFKC').toLowerCase().trim())
    .filter((v) => v.length >= 4);
  if (words.some((w) => p.includes(w) || latin.includes(toLatinKeys(w)))) return PERSONAL_PASSWORD_MESSAGE;

  return null;
}
