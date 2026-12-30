// Pilihan bahasa memakai Google Translate. Skrip Google baru dimuat setelah pengguna memilih bahasa;
// sebelum itu tidak ada yang dikirim. Server melonggarkan CSP hanya bila cookie `googtrans` ada.
import { el } from './api.js';
import { icon } from '/shared/panel/icons.js';

const DAFTAR = 'ab:Abkhaz|ace:Acehnese|ach:Acholi|aa:Afar|af:Afrikaans|sq:Albanian|alz:Alur|am:Amharic|ar:Arabic|hy:Armenian|as:Assamese|av:Avar|awa:Awadhi|ay:Aymara|az:Azerbaijani|ban:Balinese|bal:Baluchi|bm:Bambara|bci:Baoulé|ba:Bashkir|eu:Basque|btx:Batak Karo|bts:Batak Simalungun|bbc:Batak Toba|be:Belarusian|bem:Bemba|bn:Bengali|bew:Betawi|bho:Bhojpuri|bik:Bikol|bs:Bosnian|br:Breton|bg:Bulgarian|bua:Buryat|yue:Cantonese|ca:Catalan|ceb:Cebuano|ch:Chamorro|ce:Chechen|ny:Chichewa|zh-CN:Chinese (Simplified)|zh-TW:Chinese (Traditional)|chk:Chuukese|cv:Chuvash|co:Corsican|crh:Crimean Tatar (Cyrillic)|crh-Latn:Crimean Tatar (Latin)|hr:Croatian|cs:Czech|da:Danish|fa-AF:Dari|dv:Dhivehi|din:Dinka|doi:Dogri|dov:Dombe|nl:Dutch|dyu:Dyula|dz:Dzongkha|en:English|eo:Esperanto|et:Estonian|ee:Ewe|fo:Faroese|fj:Fijian|tl:Filipino|fi:Finnish|fon:Fon|fr:French|fr-CA:French (Canada)|fy:Frisian|fur:Friulian|ff:Fulani|gaa:Ga|gl:Galician|ka:Georgian|de:German|el:Greek|gn:Guarani|gu:Gujarati|ht:Haitian Creole|cnh:Hakha Chin|ha:Hausa|haw:Hawaiian|iw:Hebrew|hil:Hiligaynon|hi:Hindi|hmn:Hmong|hu:Hungarian|hrx:Hunsrik|iba:Iban|is:Icelandic|ig:Igbo|ilo:Ilocano|id:Indonesian|iu-Latn:Inuktut (Latin)|iu:Inuktut (Syllabics)|ga:Irish|it:Italian|jam:Jamaican Patois|ja:Japanese|jw:Javanese|kac:Jingpo|kl:Kalaallisut|kn:Kannada|kr:Kanuri|pam:Kapampangan|kk:Kazakh|kha:Khasi|km:Khmer|cgg:Kiga|kg:Kikongo|rw:Kinyarwanda|ktu:Kituba|trp:Kokborok|kv:Komi|gom:Konkani|ko:Korean|kri:Krio|ku:Kurdish (Kurmanji)|ckb:Kurdish (Sorani)|ky:Kyrgyz|lo:Lao|ltg:Latgalian|la:Latin|lv:Latvian|lij:Ligurian|li:Limburgish|ln:Lingala|lt:Lithuanian|lmo:Lombard|lg:Luganda|luo:Luo|lb:Luxembourgish|mk:Macedonian|mad:Madurese|mai:Maithili|mak:Makassar|mg:Malagasy|ms:Malay|ms-Arab:Malay (Jawi)|ml:Malayalam|mt:Maltese|mam:Mam|gv:Manx|mi:Maori|mr:Marathi|mh:Marshallese|mwr:Marwadi|mfe:Mauritian Creole|chm:Meadow Mari|mni-Mtei:Meiteilon (Manipuri)|min:Minang|lus:Mizo|mn:Mongolian|my:Myanmar (Burmese)|bm-Nkoo:NKo|nhe:Nahuatl (Eastern Huasteca)|ndc-ZW:Ndau|nr:Ndebele (South)|new:Nepalbhasa (Newari)|ne:Nepali|no:Norwegian|nus:Nuer|oc:Occitan|or:Odia (Oriya)|om:Oromo|os:Ossetian|pag:Pangasinan|pap:Papiamento|ps:Pashto|fa:Persian|pl:Polish|pt:Portuguese (Brazil)|pt-PT:Portuguese (Portugal)|pa:Punjabi (Gurmukhi)|pa-Arab:Punjabi (Shahmukhi)|qu:Quechua|kek:Qʼeqchiʼ|rom:Romani|ro:Romanian|rn:Rundi|ru:Russian|se:Sami (North)|sm:Samoan|sg:Sango|sa:Sanskrit|sat-Latn:Santali (Latin)|sat:Santali (Ol Chiki)|gd:Scots Gaelic|nso:Sepedi|sr:Serbian|st:Sesotho|crs:Seychellois Creole|shn:Shan|sn:Shona|scn:Sicilian|szl:Silesian|sd:Sindhi|si:Sinhala|sk:Slovak|sl:Slovenian|so:Somali|es:Spanish|su:Sundanese|sus:Susu|sw:Swahili|ss:Swati|sv:Swedish|ty:Tahitian|tg:Tajik|ber-Latn:Tamazight|ber:Tamazight (Tifinagh)|ta:Tamil|tt:Tatar|te:Telugu|tet:Tetum|th:Thai|bo:Tibetan|ti:Tigrinya|tiv:Tiv|tpi:Tok Pisin|to:Tongan|lua:Tshiluba|ts:Tsonga|tn:Tswana|tcy:Tulu|tum:Tumbuka|tr:Turkish|tk:Turkmen|tyv:Tuvan|ak:Twi|udm:Udmurt|uk:Ukrainian|ur:Urdu|ug:Uyghur|uz:Uzbek|ve:Venda|vec:Venetian|vi:Vietnamese|war:Waray|cy:Welsh|wo:Wolof|xh:Xhosa|sah:Yakut|yi:Yiddish|yo:Yoruba|yua:Yucatec Maya|zap:Zapotec|zu:Zulu'.split('|').map((x) => { const i = x.indexOf(':'); return [x.slice(0, i), x.slice(i + 1)]; });
const penamaan = (bahasa) => { try { const n = new Intl.DisplayNames(bahasa, { type: 'language', fallback: 'none' }); return (kode) => { try { return n.of(BAKU[kode] || kode) || ''; } catch { return ''; } }; } catch { return () => ''; } };
const lokal = penamaan(navigator.languages), indonesia = penamaan(['id']);
const KANAN = new Set(['ar', 'iw', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv', 'ckb', 'bal', 'fa-AF', 'pa-Arab', 'ms-Arab', 'bm-Nkoo', 'nqo']);
const BAKU = { iw: 'he', jw: 'jv', tl: 'fil' }; // kode lama Google → kode yang dikenal browser
const asli = (kode) => { try { const c = BAKU[kode] || kode, n = new Intl.DisplayNames([c], { type: 'language', fallback: 'none' }).of(c); return n ? n[0].toLocaleUpperCase(c) + n.slice(1) : ''; } catch { return ''; } };
const aktif = (/(?:^|;\s*)googtrans=(?:\/|%2F)id(?:\/|%2F)([\w-]+)/i.exec(document.cookie) || [])[1];
// Nama bahasa ditulis dalam bahasa Indonesia; yang tidak dikenal browser memakai nama Inggrisnya.
for (const d of DAFTAR) { d[2] = d[1]; d[1] = indonesia(d[0]) || d[1]; } DAFTAR.sort((a, b) => a[1].localeCompare(b[1], 'id'));
const kini = DAFTAR.find(([k]) => k === aktif && k !== 'id');

function ganti(kode) {
  // Google bisa menaruh cookie yang sama untuk domain induk, jadi keduanya dihapus.
  const induk = location.hostname.split('.').slice(-2).join('.');
  for (const d of ['', `; domain=${location.hostname}`, `; domain=.${induk}`]) document.cookie = `googtrans=; path=/; max-age=0${d}`;
  if (kode !== 'id') document.cookie = `googtrans=/id/${kode}; path=/; max-age=31536000; SameSite=Lax`;
  location.reload();
}

if (kini) {
  if (KANAN.has(kini[0])) document.documentElement.dir = 'rtl';
  document.body.append(el('div', { id: 'terjemah', hidden: true }));
  window.mulaiTerjemah = () => new window.google.translate.TranslateElement({ pageLanguage: 'id', autoDisplay: false }, 'terjemah');
  document.querySelector('.bawah .kecil')?.append(' Diterjemahkan oleh Google Translate.');
  document.head.append(el('script', { src: 'https://translate.google.com/translate_a/element.js?cb=mulaiTerjemah' }));
}

let kotak;
function buat() {
  const cari = el('input', { type: 'search', id: 'cari-bahasa', autocomplete: 'off', placeholder: 'Cari bahasa' }); cari.setAttribute('aria-label', 'Cari bahasa');
  const tombol = ([kode, nama, inggris]) => {
    const a = asli(kode), b = el('button', { type: 'button', onclick: () => ganti(kode) }, el('b', { textContent: a || nama }), ...(a && a !== nama ? [el('span', { textContent: nama })] : []));
    b.dataset.cari = `${nama} ${inggris} ${a} ${lokal(kode)} ${kode}`.toLowerCase(); if (a) b.firstChild.lang = BAKU[kode] || kode;
    if (kode === (kini?.[0] || 'id')) b.setAttribute('aria-current', 'true');
    return el('li', {}, b);
  };
  const cocok = (l) => DAFTAR.find(([k]) => k.toLowerCase() === l.toLowerCase() || (BAKU[k] || k) === l.split('-')[0]);
  const utama = [...new Set([DAFTAR.find(([k]) => k === 'id'), ...navigator.languages.map(cocok), ...(kini ? [kini] : [])].filter(Boolean))];
  const semua = el('ul', {}, ...utama.map(tombol), ...DAFTAR.filter((d) => !utama.includes(d)).map(tombol)), kosong = el('p', { textContent: 'Tidak ada bahasa yang cocok. Coba nama Inggrisnya.', hidden: true });
  cari.addEventListener('input', () => { const q = cari.value.trim().toLowerCase(); let n = 0; for (const li of semua.children) { li.hidden = !li.firstChild.dataset.cari.includes(q); n += !li.hidden; } kosong.hidden = n > 0; });
  const tutup = el('button', { type: 'button', className: 'tutup', onclick: () => kotak.close() }, icon('close')); tutup.setAttribute('aria-label', 'Tutup');
  kotak = el('dialog', { className: 'bahasa', asli: true }, el('header', {}, el('h2', { textContent: 'Pilih bahasa', id: 'judul-bahasa' }), tutup), cari, semua, kosong, el('p', { className: 'petunjuk', textContent: 'Diterjemahkan oleh Google Translate. Kalau kamu memilih bahasa lain, teks di situs ini dikirim ke Google.' }));
  kotak.setAttribute('aria-labelledby', 'judul-bahasa');
  kotak.addEventListener('click', (e) => { if (e.target === kotak) kotak.close(); });
  document.body.append(kotak);
}
for (const b of document.querySelectorAll('[data-bahasa]')) {
  b.translate = false; b.append(icon('globe'), el('span', { textContent: kini ? asli(kini[0]) || kini[1] : 'Bahasa' }));
  b.setAttribute('aria-label', kini ? `Bahasa: ${kini[1]}` : 'Bahasa');
  b.addEventListener('click', () => { if (!kotak) buat(); kotak.showModal(); kotak.querySelector('input').focus(); });
}
