/* Error codes: every code of the documents has its row, all the ways to write a code: node test/codes.js index.html axe.min.js */
const { chromium } = require('playwright'),
  path = require('path'),
  fs = require('fs');
const page = 'file://' + path.resolve(process.argv[2]),
  axe = process.argv[3] && fs.readFileSync(process.argv[3], 'utf8');
let bad = 0;
const ok = (name, good, got = '') => {
  if (!good) bad++;
  console.log((good ? 'OK   ' : 'FAIL ') + name, good ? '' : ` [${got}]`);
};
/* The codes as they stand in the tables of the TIA Portal help V21.1, of the S7-300/400 manual, 2.1 and 35 (8xNN as 89NN),
   of the APL manual, 2.1.5, of the fail-safe modules and of the G120 List Manual */
const CODES = {
  s7: '0 1 2 4 8 10 11 12 20 25 27 80C3',
  ouc: `0000 0001 0003 7000 7001 7002 7003 7004 7005 7006 8085 8086 8087 8088 8089 8090 8091 809A 809B 809C 80A0 80A1 80A2 80A3 80A4 80A5 80A7
    80AA 80B1 80B2 80B3 80B4 80B5 80B6 80B7 80B8 80C3 80C4 80C5 80C6 80C7 80C8 80C9 80CE 80D0 80D1 80D2 80D3 80E0 80E1 80E2 80E3 80E4 80E5
    80E6 80E7 80E9 80EA 80EB 80EC 80ED 80EE 8722 873A 877F 8822 8824 8832 883A 887F 8922 8924 8932 893A 897F 8A3A`,
  rtu: `0000 80C8 80C9 80D1 80D2 80E0 80E1 80E2 80E3 80E4 8180 8181 8182 8183 8184 8185 8186 8187 8188 8189 818A 818B 818C 818D 8200 8280 8281
    8282 8380 8381 8382 8383 8384 8385 8386 8387 8388 8389 8428 8452 8453 8454 8455 8456 8828 8852 8853 8855 8856 8FFF`,
  tcp: `0000 0001 0003 7000 7001 7002 7003 7004 7005 7006 80A1 80B6 80BB 80C4 80C5 80C8 8187 8188 8189 818A 818B 818C 818D 8200 8380 8381 8382
    8383 8384 8385 8386 8387 8388 8389`,
  rec: `0000 7000 7001 7002 8081 8090 8091 8092 8093 8095 8096 80A0 80A1 80A2 80A3 80A4 80A7 80A8 80A9 80AA 80AF 80B0 80B1 80B2 80B3 80B4 80B5
    80B6 80B7 80B8 80B9 80BA 80BB 80BF 80C0 80C1 80C2 80C3 80C4 80C5 80C6 80C7 80C8 80CF 80D0 80EF 8100 8801 8823 8824 8832 883A 8901 8A00 8F00`,
  ret: `0000 8085 8090 8092 8093 80A0 80A1 80B0 80B1 80B2 80B3 80C0 80C1 80C2 80F1 8512 8712 8101 8222 8323 8424 8525 8626 8827 8128 8129 8230 8231
    8332 8334 8335 843A 843C 843E 8142 8143 8144 8145 817F`,
  buf: `1381 1382 1383 1384 1385 1386 1387 1388 138A 138B 138C 138D 2521 2522 2523 2524 2525 2526 2527 2528 2529 2530 2531 2532 2533 2534 2535
    253A 253C 253D 253E 253F 2942 2943 3267 32CF 3367 33CF 34A4 3501 3502 3505 3506 3507 3508 3509 350A 350B 3571 3572 3573 3574 3575
    3576 3578 357A 3582 3583 3585 3587 35A1 35A2 35A3 35A4 35D2 35D3 35D4 35D5 35E1 35E2 35E3 35E4 35E5 35E6 3821 3822 3823 3825 3826
    3827 3831 3832 3833 3842 3854 3855 3856 3857 3858 3861 3863 3864 3865 3866 3881 38B3 38B4 38C1 38C2 38C4 38C5 38C6 38C7 38C8 38CB
    38CC 38F8 38F9 3921 3922 3923 3925 3926 3927 3931 3932 3933 3942 3951 3954 3961 3966 3968 3981 3986 39B1 39B2 39B3 39B4 39C1 39C3
    39C4 39CA 39CB 39CD 39CE 39F8 42F3 42F4 4300 4301 4302 4303 4304 4305 4306 4307 4308 4309 430A 430D 430E 430F 4318 4319 4357 4358
    43B0 43B4 43B6 43D0 43D1 43D3 43D5 43D6 43D7 43DC 43DD 43DE 43DF 43E0 43E1 43E2 43E3 43E4 43E5 43E6 43E7 43E8 43E9 43F1 43F2 43F4
    4510 4520 4521 4522 4523 4524 4525 4527 4528 4530 4532 4536 4540 4541 4542 4543 4544 4545 4546 4547 4548 454A 4550 4555 4556 4562
    4563 4567 4568 456A 456B 456C 456D 456E 456F 4570 4571 4572 4573 4574 4575 4576 4578 457A 457B 457D 457F 4580 4590 45D5 45D6 45D8
    45D9 45DA 45DD 4926 4931 4933 4934 4935 4949 494D 494E 494F 4959 497C 49A0 49A1 49A2 49A3 49A4 49A5 49A6 49A7 49A8 49B1 49B2 49B3
    49D0 49D1 49D2 49D4 49D7 49D8 49D9 49DA 510F 530D 5311 5371 5380 5395 53A2 53A4 53FF 5445 5481 5498 5545 5581 558A 558B 5598 55A5
    55A6 55A7 5868 5879 5960 5961 5962 5963 5966 5967 5968 5969 596A 596B 596C 596D 5979 597C 59A0 59A1 59A3 6253 6316 6353 6390 6500
    6501 6502 6510 6514 6515 6521 6522 6523 6524 6526 6527 6528 6529 652A 652B 652C 6532 6533 6534 6535 6536 6537 6538 6539 653A 6543
    6544 6545 6546 6547 6548 6549 6550 6551 6560 6805 6881 6905 6981 72A2 72A3 72DB 72E0 7301 7302 7303 7323 7331 7333 7334 7340 7341
    7342 7343 7344 734A 73A2 73A3 73C1 73C2 73D8 73DB 73E0 73E8 73E9 74DD 74DE 74DF 7520 7521 7522 75D1 75D2 75D6 75D7 75D9 75DA 75DC
    75DD 75DE 75DF 75E1 75E2 7852 7855 78D3 78D4 78D5 78E3 78E4 78E5 7934 7950 7951 7952 7953 7954 7955 7956 7960 7961 7962 7963 7964
    796F 7970 7971 7980 7981 7982 7983 7984 7990 7991 79D3 79D4 79D5 79E3 79E4 79E5 79E6 79E7 8900 8901 8902 8903 8904 8905 8906 8907
    8930 8931 8932 8933 8934 8935 8936 8940 8941 8942 8943 8944 8945 8946 8950 8951 8952 8953 8954 8955 8956 8957 8960 8961 8962 8963
    8964 8966 8970 8971 8972 8973 8974 8975 8980 8981 8982 8983 8984 8985 8986 8987 89B0 89B1 89B2 89B3 89B4 89B5`,
  apl: '00 28 60 68 78 80 A4 FF',
  pide: `0000_0001 0000_0002 0000_0004 0000_0008 0000_0010 0000_0020 0000_0040 0000_0080 0000_0100 0000_0200 0000_0400 0000_0800 0000_1000
    0000_2000 0000_4000 0000_8000 0001_0000 0002_0000 0004_0000 0020_0000 0040_0000 0080_0000 0100_0000 0200_0000 0400_0000 0800_0000`,
  pidw: `0000_0001 0000_0004 0000_0008 0000_0010 0000_0020 0000_0040 0000_0080 0000_0100 0000_0200 0000_0400 0000_0800 0000_1000 0000_2000
    0000_4000 0000_8000 0001_0000 0002_0000 0004_0000`,
  diag: '16#00 16#01 16#02 16#04 16#08 16#10 16#20 16#40 16#80',
  fmod: `01 05 06 07 08 10 11 13 19 1E 1F 40 41 42 43 44 45 46 47 48 49 4A 4B 4C 4D 4E 4F 51 52 54 100 103 104 105 106 118 11B 13E 140 141 142
    143 144 145 146 147 149 300 301 302 303 304 305 306 307 30A 30B 30D 30E 310 311 312 313 314 316 317 318 319 31A 31C 31D 31E 320 321 322
    323 32A 32B 32C 32F 331 332 334`,
  b15: `2500 2503 2504 2505 2520 2521 2522 2523 2524 2525 2526 2527 2528 2529 252C 2530 2531 2532 2533 2534 2535 2538 2539 253A 253B 253C 253D
    253E 253F 2550 2551 2575 2576 2577 25A1 25A2 2942 2943 3267 3268 32C9 32CF 3367 33C9 33CF 3501 3502 3505 3506 3507 3508 3509 350B 350C
    3842 3854 3855 3856 3857 3858 3861 3872 3873 38C4 38C5 38C6 38C7 38C8 38CB 38CC 38CD 38CE 38F8 38F9 3942 3951 3954 3961 3971 39C3 39C4
    39CA 39CB 39F8`,
  g120: `F01000 A01009 F01018 A01028 F01030 F01040 F01042 F01107 F01112 F01505 A01590 F01600 F01611 N01620 F01650 A01666 A01699 F01770 A01900
    F01910 A01920 F03505 A05000 A05001 A05002 A05004 A05006 F06310 A06921 F06922 F07011 A07012 A07015 F07016 F07080 A07200 F07220 F07300
    F07320 A07321 F07330 F07331 A07352 A07400 A07401 A07402 F07404 F07405 F07406 A07409 F07410 F07411 F07426 A07428 F07435 F07445 A07530
    F07800 F07801 F07802 A07805 F07806 F07807 F07810 A07850 A07851 A07852 F07860 F07861 F07862 A07891 F07894 A07892 F07895 A07893 F07896
    F07900 F07901 F07902 A07903 A07910 A07920 F07923 A07921 F07924 A07922 F07925 A07927 A07929 F07936 F07950 A07980 A07981 F07983 F07990
    A07991 A07994 F08501 F08502 A08511 A08526 A08565 F30001 F30002 F30003 F30004 F30005 F30011 F30012 F30013 F30015 A30016 F30017 F30021
    F30022 F30024 F30025 F30027 A30030 A30031 F30035 F30036 F30037 A30042 A30049 F30051 F30052 A30054 F30055 A30057 F30059 F30068 F30071
    F30072 F30074 F30075 F30081 A30502 F30600 F30611 A30920 A50001 A50010 A50020`,
};
/* Which PID block has the bit: C PID_Compact, 3 PID_3Step, T PID_Temp; the bits not named here are in all three */
const BLOCKS = {
  pide: {
    '0000_0008': 'CT',
    '0000_0040': 'T',
    '0000_0080': 'C3',
    '0000_2000': '3',
    '0000_4000': '3',
    '0000_8000': '3',
    '0002_0000': 'CT 3',
    '0020_0000': 'T',
    '0040_0000': 'T',
    '0080_0000': 'T',
    '0100_0000': 'T',
    '0200_0000': 'T',
    '0400_0000': 'T',
    '0800_0000': 'T',
  },
  pidw: {
    '0000_0400': '3',
    '0000_0800': '3',
    '0000_2000': '3',
    '0000_4000': 'T',
    '0000_8000': 'T',
    '0001_0000': 'T',
    '0002_0000': 'T',
    '0004_0000': 'T',
  },
};
/* What is typed, the group, the codes that are left, words of the answer */
const CASES = [
  ['80C8', 'rtu', '80C8 80C8', /скорость, чётность/],
  ['16#80c8', 'rtu', '80C8 80C8', /скорость, чётность/],
  ['W#16#80C8', 'rtu', '80C8 80C8', /скорость, чётность/],
  [' 80 c8 ', 'rtu', '80C8 80C8', /скорость, чётность/],
  ['-32568', 'rtu', '80C8 80C8', /скорость, чётность/, '16#80C8'],
  ['−32568', 'rtu', '80C8 80C8', /скорость, чётность/, '16#80C8'],
  ['32968', 'rtu', '80C8 80C8', /скорость, чётность/, '16#80C8'],
  ['8182', 'rtu', '8182', /0 нет, 1 odd, 2 even/],
  ['8381', 'tcp', '8381', /исключение 01/],
  ['80A3', 'ouc', '80A3 80A3 80A3', /T_DIAG/],
  ['80E', 'tcp', '', /./],
  ['4', 's7', '416#0004', /указател/],
  ['16#0014', 's7', '2016#0014', /Слишком много/],
  ['14', 's7', '2016#0014', /Слишком много/],
  ['19', 's7', '2516#0019', /Связь началась/],
  ['20', 's7', '2016#0014', /Слишком много/],
  ['B', 's7', '1116#000B', /прежнее ещё выполняется/],
  ['80C3', 's7', '80C3', /Слишком много/],
  ['DE80B000', 'rec', '80B0', /INDEX/],
  ['DW#16#DF80_B600', 'rec', '80B6', /отказало/],
  ['C080A301', 'rec', '80A3', /недоступно/],
  ['-561991936', 'rec', '80AA–80AF', /изготовителя/, '16#80AF'],
  ['80AC', 'rec', '80AA–80AF', /изготовителя/],
  ['80E5', 'rec', '80Dx, 80Ex', /изготовителя/],
  ['8722', 'ret', '808x, 80Fx, 85xy, 87xy|8x22', /Номер параметра: 7/],
  ['80С8', 'rtu', '80C8 80C8', /скорость, чётность/] /* the Russian С */,
  ['80ВА', 'rec', '80BA 80BA', /primary AR.*изготовителя/],
  ['80B7', 'ouc', '80B7 80B7', /T selector.*block_length/],
  ['8823', 'rec', '8xyy|8x23', /TINFO.*Номер параметра: 8.*область приёма/],
  ['8A3A', 'ret', '8x3A', /не загружен.*Номер параметра: 10/],
  ['8C24', 'ret', '8x24', /Номер параметра: 12/],
  ['16#73A3', 'buf', '73A3', /потеряла резерв/],
  ['W#16#39C4', 'buf', '39C4', /Отказ станции DP/],
  ['38c4', 'buf', '38C4', /вернулась/],
  ['3821', 'buf', '3921, 3821', /3821: устранено/],
  ['4562', 'buf', '4562', /OB 121 не загружен/],
  ['45D9', 'buf', '49D9, 45D9', /модуля SYNC/],
  ['8954', 'buf', '8x54', /Обрыв провода.*пришло/],
  ['8854', 'buf', '8x54', /Обрыв провода.*ушло/],
  ['B123', 'buf', '9xyy, Axyy, Bxyy', /программа/],
  ['16#80', 'apl', '80128', /исправен/],
  ['128', 'apl', '80128', /исправен/],
  ['96', 'apl', '6096', /имитация/],
  ['40', 'apl', '2840', /в процессе/],
  ['0', 'apl', '000', /недействительно/],
  ['a4', 'apl', 'A4164', /обслуживания/],
  ['16#0001_0800', 'pide', '0000_0800 0001_0000', /OB циклического прерывания.*ManualValue/],
  ['10800', 'pide', '0000_0800 0001_0000', /OB циклического прерывания.*ManualValue/],
  ['3', 'pide', '0000_0001 0000_0002', /InputUpperLimit.*Input_PER/],
  ['2048', 'pide', '0000_0800', /EnMonitoring/, '16#0000_0800'],
  ['67584', 'pide', '0000_0800 0001_0000', /ManualValue/, '16#0001_0800'],
  ['16#2048', 'pide', '0000_0008 0000_0040 0000_2000', /Feedback_PER/],
  ['DW#16#0002_0000', 'pide', '0002_0000 0002_0000', /SubstituteOutput.*SavePosition/],
  ['16#0008_0001', 'pide', '0000_0001', /InputUpperLimit/, 'Нет в документах: 16#0008_0000'],
  ['16#0000_0000', 'pide', '', /./, 'Ошибок нет.'],
  ['0', 'pidw', '', /./, 'Предупреждений нет.'],
  ['16#0000_0005', 'pidw', '0000_0001 0000_0004', /точку перегиба.*пределами/],
  ['16#12', 'diag', 'Бит 116#02|Бит 416#10', /канала.*время контроля/],
  ['16', 'diag', 'Бит 416#10', /F-система обнаружила timeout/, '16#10'],
  ['16#0000_0040', 'diag', 'Бит 616#40', /CRC/],
  ['0', 'diag', 'DIAG = 016#00', /PASS_ON.*ACK_REQ/],
  ['4D', 'fmod', '4D, 31977, 793', /CRC/],
  ['4DH', 'fmod', '4D, 31977, 793', /CRC/],
  ['0x004D', 'fmod', '4D, 31977, 793', /CRC/],
  ['77', 'fmod', '4D, 31977, 793', /CRC/],
  ['16D', 'fmod', '1016', /параметрах/],
  ['10', 'fmod', '1016', /параметрах/],
  ['5', 'fmod', '05', /Перегрев/],
  ['774D', 'fmod', '306774', /Питание датчиков/],
  ['0x0301', 'fmod', '300, 301, 302, 303768, 769, 770, 771', /1 это 0\/1/],
  ['31', 'fmod', '1F31', /прошивки/],
  ['common mode', 'fmod', '118280|ET 200M', /MANA/],
  ['F07011', 'g120', 'F07011', /Перегрев двигателя/],
  ['7011', 'g120', 'F07011', /Перегрев двигателя/],
  ['f30001', 'g120', 'F30001', /перегрузку по току/],
  ['Ф30001', 'g120', 'F30001', /перегрузку по току/],
  ['А7851', 'g120', 'A07850, A07851, A07852', /p2116/] /* the Russian А */,
  ['шильдик', 'g120', 'F07801|F07950|F07983', /шильдик/],
  ['16#02:2522', 'b15', '2522', /индекс массива.*остаётся в RUN/],
  ['DW#16#0002:3507', 'b15', '3507', /Events to be queued/],
  ['3501', 'b15', '3501', /RE_TRIGR/],
  ['39cb', 'b15', '39CB, 38CB', /имя устройства/],
  ['i-device', 'b15', '39F8, 38F8|38F9', /submodules/],
  ['stop', 'b15', 'STOP|STOP|STOP|STOP|STOP', /Help on event/],
];
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    p = await (await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })).newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(page);
  await p.tap('.tile[data-tab=book]');
  await p.tap('.tile[data-tab=codes]');
  const pick = async (set) => {
    const b = `#codes .choices:not(#ecElse) [data-set=${set}]`;
    await p.tap(`#codes [data-part=${await p.$eval(b, (e) => e.parentNode.dataset.for.split('=')[1])}]`);
    await p.tap(b);
  };
  const rows = () => p.$$eval('#ecList li', (l) => l.map((e) => [e.querySelector('b').textContent, e.querySelector('div').innerText]));
  const say = () => p.textContent('#ecSay');
  const others = () => p.$$eval('#ecElse:not([hidden]) button', (l) => l.map((e) => e.dataset.set).join());

  ok('сначала вся таблица PUT и GET', (await rows()).length === 12 && !(await say()) && !(await others()));
  for (const set in CODES) {
    await pick(set);
    const list = CODES[set].split(/\s+/),
      none = [];
    for (const c of list) {
      await p.fill('#ecCode', c);
      if (!(await rows()).length) none.push(c);
    }
    ok(`${set}: у каждого кода из документов есть строка (${list.length})`, !none.length, none.join());
    await p.fill('#ecCode', '');
    const all = await rows();
    ok(
      `${set}: в таблице нет пустых и одинаковых строк (${all.length})`,
      new Set(all.map(String)).size === all.length && all.every(([, t]) => t.length > 9),
    );
  }
  for (const [typed, set, codes, words, hint = ''] of CASES) {
    await pick(set);
    await p.fill('#ecCode', typed);
    const r = await rows(),
      left = r.map(([c]) => c),
      want = codes.includes('|') ? codes.split('|') : /[–,]|^Бит|^DIAG/.test(codes) ? [codes] : codes.split(' ').filter(Boolean);
    ok(
      `${typed.trim()} в группе ${set}`,
      left.join('|') === want.join('|') &&
        (want.length
          ? words.test(r.map(([, t]) => t.replace(/\s+/g, ' ')).join(' ')) && (await say()) === hint
          : !hint || (await say()) === hint),
      left.join('|') + ' ' + (await say()),
    );
  }
  await pick('rtu');
  await p.fill('#ecCode', '80');
  ok(
    'начало кода: все, что так начинаются',
    (await rows()).every(([c]) => c.startsWith('80')) && (await rows()).length === 10,
    (await rows()).length,
  );
  await pick('ret');
  ok(
    '80 не попадает на общие коды: параметра 0 нет',
    (await rows()).every(([c]) => c[1] === '0'),
  );
  await p.fill('#ecCode', '-3');
  ok('число со знаком ещё не дописано: вся таблица', (await rows()).length === 34, (await rows()).length);

  await pick('s7');
  await p.fill('#ecCode', '80A1');
  ok('кода нет в группе: показано, где он есть', /Есть здесь/.test(await say()) && (await others()) === 'ouc,tcp,rec,ret', await others());
  await p.tap('#ecElse [data-set=tcp]');
  ok(
    'переход в другую группу с тем же кодом',
    (await p.getAttribute('#codes [data-set=tcp]', 'aria-pressed')) === 'true' && (await rows())[0][0] === '80A1' && !(await others()),
  );
  await p.fill('#ecCode', '20');
  ok('20 не из Modbus TCP: это PUT и GET', (await others()) === 's7', await others());
  await p.fill('#ecCode', 'F07011');
  ok('код привода есть только у G120', (await others()) === 'g120', await others());
  await p.fill('#ecCode', 'обрыв провода');
  ok('слово: группы, где оно есть', (await others()) === 'buf,fmod,g120', await others());
  await p.tap('#ecElse [data-set=fmod]');
  ok(
    'переход по слову: вкладка группы и её строки',
    (await p.getAttribute('#codes [data-part=cpu]', 'aria-pressed')) === 'true' &&
      (await rows()).every(([, t]) => /обрыв/i.test(t)) &&
      !(await others()),
  );
  await p.tap('#codes [data-part=net]');
  ok('вкладка помнит свою группу', (await p.getAttribute('#codes [data-set=tcp]', 'aria-pressed')) === 'true' && (await others()) !== '');
  for (const t of ['0999', 'кукушка', '<b>', '80C8F', '123456789012']) {
    await p.fill('#ecCode', t);
    const r = await rows();
    ok(`«${t}»: нет такого кода`, !r.length && /нет/.test(await say()) && (await p.isHidden('#ecCard')), r.length + (await say()));
  }

  for (const set in BLOCKS) {
    await pick(set);
    const no = [];
    for (const c of CODES[set].split(/\s+/)) {
      await p.fill('#ecCode', '16#' + c);
      const tags = await p.$$eval('#ecList li div', (l) => l.map((e) => e.querySelector('small')?.textContent || ''));
      const got = tags
        .map((t) =>
          t
            .split(', ')
            .map((b) => ({ PID_Compact: 'C', PID_3Step: '3', PID_Temp: 'T' })[b] || '')
            .join(''),
        )
        .join(' ');
      if (got !== (BLOCKS[set][c] || '')) no.push(c + ' ' + got);
    }
    ok(`${set}: у каждого бита названы его блоки`, !no.length, no.join());
  }

  await pick('diag');
  await p.fill('#ecCode', '16#10');
  await p.reload();
  ok('после перезагрузки открыта вкладка этой группы', (await p.isVisible('#codes [data-set=diag]')) && (await rows()).length === 1);
  await pick('rec');
  await p.fill('#ecCode', '80B0');
  await p.reload();
  ok('после перезагрузки те же группа и код', (await rows()).length === 1 && (await p.inputValue('#ecCode')) === '80B0');
  await p.tap('#menuBtn');
  await p.tap('#reset');
  await Promise.all([p.waitForNavigation(), p.tap('#reset')]);
  await p.evaluate(() => window.pidApp.show('codes'));
  ok('сброс возвращает исходное', (await rows()).length === 12 && (await p.inputValue('#ecCode')) === '');
  for (const s of ['{"set":"zz","code":7}', 'null', '5', '{']) {
    await p.evaluate((s) => localStorage.setItem('pid-codes', s), s);
    await p.reload();
    ok(`испорченная запись ${s}`, (await p.isVisible('#ecCode')) && !errs.length, errs.join());
  }
  await p.fill('#ecCode', '');

  for (const width of [320, 360, 393, 412, 1280]) {
    await p.setViewportSize({ width, height: 740 });
    const out = [];
    for (const [set, code] of [...Object.keys(CODES).map((s) => [s, '']), ['s7', '80A1'], ['ret', '8722'], ['s7', 'обрыв']]) {
      await pick(set);
      await p.fill('#ecCode', code);
      const e = await p.evaluate(() => {
        const r = [];
        if (document.documentElement.scrollWidth > innerWidth) r.push('шире экрана');
        for (const e of document.querySelectorAll('#codes :is(button, b, small, input, p, li)'))
          if (e.getClientRects().length && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
            r.push('обрезано ' + e.textContent);
        for (const e of document.querySelectorAll('#codes button b')) {
          const q = e.getBoundingClientRect(),
            w = e.parentNode.getBoundingClientRect();
          if (q.width && (q.left < w.left || q.right > w.right)) r.push('не помещается ' + e.textContent);
        }
        const size = (e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height].map((x) => x.toFixed(1)).join('×');
        // The odd last button takes the whole row
        for (const g of document.querySelectorAll('#codes .choices:not([hidden])')) {
          const all = [...g.children];
          if (new Set(all.slice(0, all.length & ~1).map(size)).size > 1 || new Set(all.map((e) => e.offsetHeight)).size > 1)
            r.push('разные кнопки ' + all.map(size));
        }
        const left = [...document.querySelectorAll('#ecList li div')].map((e) => e.getBoundingClientRect().left.toFixed(1));
        if (new Set(left).size > 1) r.push('столбец не ровный');
        return r;
      });
      out.push(...e.map((x) => set + ': ' + x));
    }
    ok(`${width} px: ровно, ничего не обрезано`, !out.length, out.slice(0, 5).join('; '));
  }
  if (axe) {
    await p.setViewportSize({ width: 360, height: 740 });
    await p.evaluate(axe);
    for (const ui of ['dark', 'light'])
      for (const [set, code] of [
        ['ouc', ''],
        ['s7', '80A1'],
        ['pide', ''],
        ['fmod', '4D'],
      ]) {
        await p.evaluate((ui) => document.documentElement.setAttribute('data-ui', ui), ui);
        await pick(set);
        await p.fill('#ecCode', code);
        const v = await p.evaluate(async () =>
          (await axe.run('#codes')).violations.map((v) => v.id + ': ' + v.nodes[0].target + ' ' + (v.nodes[0].any[0]?.message || '')),
        );
        ok(`axe, ${ui}, ${set} ${code}`, !v.length, v.join('; '));
      }
  }
  ok('без ошибок на странице', !errs.length, errs.join());
  await b.close();
  console.log(bad ? `ПЛОХО: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
