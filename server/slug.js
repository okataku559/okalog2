// URLに使う英字の名前。新しい市やエリアは、ここに足すだけで読みやすいURLになる。
// 表にない名前は「x-」＋文字コードにするので、足さなくても重ならず、壊れない。
const PREF = {
  北海道:'hokkaido',青森県:'aomori',岩手県:'iwate',宮城県:'miyagi',秋田県:'akita',山形県:'yamagata',福島県:'fukushima',
  茨城県:'ibaraki',栃木県:'tochigi',群馬県:'gunma',埼玉県:'saitama',千葉県:'chiba',東京都:'tokyo',神奈川県:'kanagawa',
  新潟県:'niigata',富山県:'toyama',石川県:'ishikawa',福井県:'fukui',山梨県:'yamanashi',長野県:'nagano',岐阜県:'gifu',静岡県:'shizuoka',愛知県:'aichi',
  三重県:'mie',滋賀県:'shiga',京都府:'kyoto',大阪府:'osaka',兵庫県:'hyogo',奈良県:'nara',和歌山県:'wakayama',
  鳥取県:'tottori',島根県:'shimane',岡山県:'okayama',広島県:'hiroshima',山口県:'yamaguchi',徳島県:'tokushima',香川県:'kagawa',愛媛県:'ehime',高知県:'kochi',
  福岡県:'fukuoka',佐賀県:'saga',長崎県:'nagasaki',熊本県:'kumamoto',大分県:'oita',宮崎県:'miyazaki',鹿児島県:'kagoshima',沖縄県:'okinawa',
};
// 市区町村とエリア（市の名前がそのままエリア名になっている所も多いので、1つの表にまとめる）
const PLACE = {
  // 大阪市のエリア
  '梅田・北新地・中之島':'umeda','心斎橋・難波・道頓堀':'namba','天王寺・阿倍野':'tennoji','新世界・西成':'shinsekai','京橋・鶴橋':'kyobashi',
  '堀江・南船場':'horie','新大阪・十三':'shin-osaka','ベイエリア':'bay-area','大阪市南部':'osaka-south','大阪市東部':'osaka-east',
  // 大阪府
  大阪市:'osaka',大阪市生野区:'osaka-ikuno',大阪市福島区:'osaka-fukushima',生野区:'ikuno',福島:'fukushima',福島区:'fukushima-ku',
  堺市:'sakai',堺区:'sakai-ku',中区:'naka',北区:'kita',南区:'minami',東区:'higashi',西区:'nishi',美原区:'mihara',
  八尾市:'yao',吹田市:'suita',大東市:'daito',守口市:'moriguchi',寝屋川市:'neyagawa',東大阪市:'higashiosaka',枚方市:'hirakata',池田市:'ikeda',
  河内長野市:'kawachinagano',泉佐野市:'izumisano',箕面市:'minoh',羽曳野市:'habikino',茨木市:'ibaraki',藤井寺市:'fujiidera',豊中市:'toyonaka',高槻市:'takatsuki',岸和田市:'kishiwada',門真市:'kadoma',松原市:'matsubara',和泉市:'izumi',
  // 京都府
  京都市:'kyoto',上京区:'kamigyo',中京区:'nakagyo',下京区:'shimogyo',左京区:'sakyo',右京区:'ukyo',東山区:'higashiyama',山科区:'yamashina',伏見区:'fushimi',西京区:'nishikyo',
  京丹後市:'kyotango',城陽市:'joyo',宇治市:'uji',宮津市:'miyazu',福知山市:'fukuchiyama',亀岡市:'kameoka',長岡京市:'nagaokakyo',舞鶴市:'maizuru',
  // 兵庫県
  神戸市:'kobe',中央区:'chuo',兵庫区:'hyogo-ku',東灘区:'higashinada',灘区:'nada',須磨区:'suma',長田区:'nagata',垂水区:'tarumi',
  三田市:'sanda',丹波市:'tamba',丹波篠山市:'tambasasayama',伊丹市:'itami',加古川市:'kakogawa',加東市:'kato',南あわじ市:'minamiawaji',淡路市:'awaji',洲本市:'sumoto',姫路市:'himeji',宝塚市:'takarazuka',
  尼崎市:'amagasaki',朝来市:'asago',芦屋市:'ashiya',西宮市:'nishinomiya',久出ケ谷町:'kudegatani',西脇市:'nishiwaki',明石市:'akashi',豊岡市:'toyooka',川西市:'kawanishi',
  // そのほか
  伊勢市:'ise',帯広市:'obihiro',旭川市:'asahikawa',札幌市:'sapporo',豊平区:'toyohira',東神楽町:'higashikagura',
  和歌山市:'wakayama',有田郡:'arida-gun',東牟婁郡:'higashimuro-gun',紀の川市:'kinokawa',富谷市:'tomiya',仙台市:'sendai',山形市:'yamagata',酒田市:'sakata',出雲市:'izumo',松江市:'matsue',尾道市:'onomichi',広島市:'hiroshima',
  世田谷区:'setagaya',千代田区:'chiyoda',杉並区:'suginami',港区:'minato',新宿区:'shinjuku',渋谷区:'shibuya',台東区:'taito',豊島区:'toshima',品川区:'shinagawa',目黒区:'meguro',
  名護市:'nago',那覇市:'naha',彦根市:'hikone',東近江市:'higashiomi',大津市:'otsu',福岡市:'fukuoka',博多区:'hakata',早良区:'sawara',郡山市:'koriyama',佐世保市:'sasebo',長崎市:'nagasaki',霧島市:'kirishima',鹿児島市:'kagoshima',名古屋市:'nagoya',横浜市:'yokohama',奈良市:'nara',
};
const GENRE = {
  '居酒屋・ダイニングバー':'izakaya','焼肉・ホルモン':'yakiniku','焼き鳥・鳥料理':'yakitori','寿司・海鮮':'sushi','和食・日本料理':'washoku','うどん・そば':'udon-soba',
  'お好み焼き・粉もん':'okonomiyaki','ラーメン':'ramen','カレー':'curry','中華料理':'chinese','韓国料理':'korean','アジア・エスニック料理':'asian','イタリアン・フレンチ':'italian-french',
  '洋食・西洋料理':'yoshoku','天ぷら・とんかつ':'tempura-tonkatsu','鍋（しゃぶしゃぶ・もつ鍋等）':'nabe','バー・お酒':'bar','カフェ・スイーツ':'cafe-sweets','その他':'other',
};
export const TABLES = {pref: PREF, place: PLACE, genre: GENRE};
const BACK = Object.fromEntries(Object.entries(TABLES).map(([k, t]) => [k, new Map(Object.entries(t).map(([a, b]) => [b, a]))]));

const code = v => 'x-' + [...new TextEncoder().encode(v)].map(b => b.toString(16).padStart(2, '0')).join('');
const uncode = s => {
  if (!/^x-([0-9a-f]{2})+$/.test(s)) return null;
  try { return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(Uint8Array.from(s.slice(2).match(/../g), x => parseInt(x, 16))); } catch { return null; }
};
export const slug = (kind, name) => Object.hasOwn(TABLES[kind], name) ? TABLES[kind][name] : code(name);
export const unslug = (kind, s) => BACK[kind].get(s) ?? uncode(s);

export const areaPath = (s, genre) => {
  const v = [s.pref, s.city, s.area]; if (v.some(x => !x)) return '';
  return '/area/' + [slug('pref', v[0]), slug('place', v[1]), slug('place', v[2]), ...(genre ? [slug('genre', genre)] : [])].join('/');
};
export const genrePath = g => g ? '/genre/' + slug('genre', g) : '';
export const shopPath = id => '/shop/' + encodeURIComponent(id);
