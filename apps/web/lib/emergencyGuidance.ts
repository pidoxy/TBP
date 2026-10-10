/** Static emergency guidance (FR-OFF-03). No AI, no network: this file is rendered at build time into /emergency and cached by the service worker.
 *  Non-English text is a DRAFT until native speakers and a clinician sign it off (review-packs/, WP-38); English is always shown beside it. */
export type GuideLang = 'en' | 'pcm' | 'ha' | 'yo' | 'ig';
export interface Guide { name: string; title: string; call: string; signsTitle: string; signs: string[]; doTitle: string; steps: string[]; note: string }

export const GUIDE: Record<GuideLang, Guide> = {
  en: {
    name: 'English', title: 'Emergency guidance', call: 'Call 112',
    signsTitle: 'Go to a health facility now if you see any of these:',
    signs: ['Trouble breathing, or blue lips', 'Chest pain or pressure', 'Fits (shaking) or cannot be woken', 'Heavy bleeding that will not stop, or bleeding in pregnancy', 'Sudden weakness on one side, slurred speech or a drooping face', 'Swallowed poison, or a snake bite', 'A baby under 2 months with fever, or a child who cannot drink or vomits everything', 'Thoughts of harming yourself'],
    doTitle: 'While you get help:',
    steps: ['Call 112, or take the person to the nearest health facility now. Do not wait to see if it gets better.', 'Stay with the person.', 'If they are not awake but are breathing, lay them on their side.', 'Do not give food or drink to someone who is not fully awake.', 'Take their medicines and any health papers with you.'],
    note: 'Guidance only — not a diagnosis.',
  },
  pcm: {
    name: 'Nigerian Pidgin', title: 'Emergency guide', call: 'Call 112',
    signsTitle: 'Go hospital now if you see any of dis:',
    signs: ['Wahala to breathe, or blue lips', 'Chest pain or chest dey press', 'Fit (body dey shake) or person no dey wake', 'Plenty blood wey no wan stop, or blood for pregnant woman', 'Body dey weak for one side, mouth dey twist or talk no clear', 'Person don drink poison, or snake bite am', 'Small pikin wey never reach 2 months wey get fever, or pikin wey no fit drink or dey vomit everything', 'Thought to hurt yourself'],
    doTitle: 'As you dey find help:',
    steps: ['Call 112, or carry person go hospital now. No wait make e see if e go better.', 'Stay with the person.', 'If person no wake but dey breathe, lay am for im side.', 'No give food or water to person wey no wake well.', 'Carry im medicine and any hospital paper go.'],
    note: 'Guide only — e no be diagnosis.',
  },
  ha: {
    name: 'Hausa', title: 'Jagorar gaggawa', call: 'Kira 112',
    signsTitle: 'Ka je asibiti yanzu idan ka ga ɗayan waɗannan:',
    signs: ['Wahalar numfashi, ko leɓɓa masu launin shuɗi', 'Ciwon ƙirji ko matsewar ƙirji', 'Farfaɗiya (girgiza) ko ba a iya tashe shi', 'Zubar jini mai yawa wanda ba ya tsayawa, ko zubar jini lokacin ciki', 'Rauni kwatsam a gefe ɗaya, magana ba ta fita sosai ko fuska ta karkace', 'An sha guba, ko maciji ya cije', 'Jariri ƙasa da watanni 2 mai zazzaɓi, ko yaro da ba ya iya sha ko yana amai komai', 'Tunanin cutar da kanka'],
    doTitle: 'Yayin da kake neman taimako:',
    steps: ['Kira 112, ko ka kai mutumin asibiti mafi kusa yanzu. Kada ka jira ka ga ko zai sauƙaƙa.', 'Ka zauna tare da mutumin.', 'Idan bai farka ba amma yana numfashi, ka kwantar da shi a gefe.', 'Kada ka ba wanda bai farka sosai abinci ko abin sha.', 'Ka ɗauki magungunansa da takardun lafiya.'],
    note: 'Shawara ce kawai — ba bincike ba.',
  },
  yo: {
    name: 'Yorùbá', title: 'Ìtọ́sọ́nà pàjáwìrì', call: 'Pe 112',
    signsTitle: 'Lọ sí ilé ìwòsàn nísinsin yìí tí o bá rí èyíkéyìí nínú wọ̀nyí:',
    signs: ['Ìṣòro mímí, tàbí ètè aláwọ̀ búlúù', 'Ìrora tàbí ìfúnpọ̀ àyà', 'Ẹ̀gbà (ìgbọ̀n) tàbí a kò lè jí i', 'Ìṣẹ̀jẹ̀ púpọ̀ tí kò dúró, tàbí ìṣẹ̀jẹ̀ lákòókò oyún', 'Àìlágbára lójijì ní ẹ̀gbẹ́ kan, ọ̀rọ̀ tí kò yé tàbí ojú tí ó wọ́', 'Mímu májèlé, tàbí ejò jẹ ní', 'Ọmọ ọwọ́ tí kò tó oṣù méjì tí ó ní ibà, tàbí ọmọ tí kò lè mu tàbí tí ń bì gbogbo nǹkan', 'Ìrò láti pa ara ẹni lára'],
    doTitle: 'Nígbà tí o ń wá ìrànlọ́wọ́:',
    steps: ['Pe 112, tàbí gbé ẹni náà lọ sí ilé ìwòsàn tó súnmọ́ jù nísinsin yìí. Má dúró kí o rí bóyá yóò dára.', 'Dúró ti ẹni náà.', 'Tí kò bá jí ṣùgbọ́n tí ó ń mí, tẹ́ ẹ sí ẹ̀gbẹ́ rẹ̀.', 'Má fún ẹni tí kò jí dáadáa ní oúnjẹ tàbí omi.', 'Mú oògùn rẹ̀ àti àwọn ìwé ìlera rẹ̀ lọ́wọ́.'],
    note: 'Ìmọ̀ràn nìkan ni — kìí ṣe ìwádìí àìsàn.',
  },
  ig: {
    name: 'Igbo', title: 'Nduzi ihe mberede', call: 'Kpọọ 112',
    signsTitle: 'Gaa ụlọ ọgwụ ugbu a ma ọ bụrụ na ị hụ otu n’ime ndị a:',
    signs: ['Nsogbu iku ume, ma ọ bụ egbugbere ọnụ na-acha anụnụ anụnụ', 'Mgbu ma ọ bụ nrụgide n’obi', 'Ọdịdọ (ịma jijiji) ma ọ bụ a pụghị ịkpọte ya', 'Ọbara na-agba nke ukwuu nke na-adịghị akwụsị, ma ọ bụ ọbara n’oge ime', 'Adịghị ike mberede n’otu akụkụ, okwu na-adịghị doo anya ma ọ bụ ihu na-ehulata', 'Ọ risịrị nsi, ma ọ bụ agwọ taa ya', 'Nwa ọhụrụ na-erughị ọnwa 2 nwere ahụ ọkụ, ma ọ bụ nwa na-enweghị ike ṅụọ ihe ma ọ bụ na-agbọ ihe niile', 'Echiche imerụ onwe gị ahụ'],
    doTitle: 'Mgbe ị na-achọ enyemaka:',
    steps: ['Kpọọ 112, ma ọ bụ kpọga onye ahụ n’ụlọ ọgwụ kacha nso ugbu a. Echegbula ka ọ gaa nke ọma.', 'Nọnyere onye ahụ.', 'Ọ bụrụ na ọ naghị eteta mana ọ na-eku ume, dobe ya n’akụkụ.', 'Enyela onye na-etetaghị nke ọma nri ma ọ bụ mmiri.', 'Were ọgwụ ya na akwụkwọ ahụike ya.'],
    note: 'Nduzi naanị — ọ bụghị nyocha ọrịa.',
  },
};
