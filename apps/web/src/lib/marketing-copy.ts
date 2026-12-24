import type { Question } from '@/components/search-details';
import { consentText } from './catalog';
import type { Locale } from './locale-registry';
import { expand, extra, strings } from './funnel-copy';

const home = {
  en: {
    eyebrow: 'OPEN SOURCE · RUST · MCP', title: 'Documents in.', accent: 'Markdown out.',
    summary: 'Turn PDFs, Word files, web pages and audio into clean Markdown your agents can use. One local engine for the terminal and MCP clients.',
    tryStudio: 'Try Studio Free', getPro: 'Get Anymd Pro', openStudio: 'Open Studio',
    install: 'Installation options', copyInstall: 'Copy install command', copyPip: 'Copy pip install command', copyUvx: 'Copy uvx command', or: 'or', copied: 'Copied', copyFailed: 'Select and copy the text',
    formats: 'Supported inputs', localFiles: 'STUDIO · LOCAL FILES', audio: 'Audio', urls: 'Web URLs: CLI / MCP',
    workflow: '01 / THE WORKFLOW', workflowTitle: 'From source file', workflowAccent: 'to citable text.',
    steps: [
      ['Read what’s there.', 'Extract useful text and structure from reports, spreadsheets and presentations. Keep page boundaries for PDFs.'],
      ['Use it in your own tools.', 'Pipe Markdown into your shell or let Claude, Cursor and other MCP clients call Anymd directly.'],
      ['Check it against the source.', 'With Pro, verify a PDF quote or cite an exact video frame using the native CLI or MCP server.'],
    ],
    proTitle: 'Give your citations a source.', proDetail: 'PDF quote verification and video frame evidence. Works offline. Pay once; no subscription.', seePrice: 'See Pro pricing',
    faq: 'Frequently asked questions', questions: [
      { question: 'Can I convert a file for free?', answer: 'Yes. Try supported files in Studio or install the free, open-source CLI and MCP server. You do not need an account for local conversion.' },
      { question: 'Does Studio upload my document?', answer: 'No. Studio uses WebAssembly to convert supported files in your browser. Use the CLI or MCP server for web URLs.' },
      { question: 'What does Anymd Pro add?', answer: 'Pro verifies PDF quotes against exact page locations and supplies evidence for video frames from the native CLI or MCP server.' },
    ],
  },
  'zh-TW': {
    eyebrow: '開放原始碼 · RUST · MCP', title: '讀取文件，', accent: '輸出 Markdown',
    summary: '將 PDF、Word 文件、網頁和音訊轉成易讀的 Markdown，讓 AI 工具直接使用。終端機和 MCP 用戶端共用同一套本機轉檔引擎。',
    tryStudio: '免費試用轉檔工作室', getPro: '選購 Anymd Pro', openStudio: '開啟轉檔工作室',
    install: '安裝方式', copyInstall: '複製安裝指令', copyPip: '複製 pip 安裝指令', copyUvx: '複製 uvx 指令', or: '或', copied: '已複製', copyFailed: '請選取指令後手動複製',
    formats: '支援的輸入格式', localFiles: 'STUDIO · 本機檔案', audio: '音訊', urls: '網頁網址：CLI／MCP',
    workflow: '01 / 使用流程', workflowTitle: '從原始文件', workflowAccent: '到可查證的引用',
    steps: [
      ['保留文件結構', '從報告、試算表和簡報擷取文字與結構。轉換 PDF 時也會保留分頁。'],
      ['接到你慣用的工具', '在終端機把 Markdown 傳給下一個指令，或讓 Claude、Cursor 等 MCP 用戶端直接呼叫 Anymd。'],
      ['回到原始資料查證', '使用 Pro，即可透過本機 CLI 或 MCP 伺服器核對 PDF 引文，或引用影片中的確切影格。'],
    ],
    proTitle: '讓每筆引用都能查證', proDetail: '核對 PDF 引文，或擷取影片影格作為佐證。可離線使用，買斷制，不必訂閱。', seePrice: '查看 Pro 價格',
    faq: '常見問題', questions: [
      { question: '可以免費轉檔嗎？', answer: '可以。你可在 Studio 轉換支援的檔案，或安裝免費且開放原始碼的 CLI 和 MCP 伺服器。在本機轉檔不需要帳號。' },
      { question: 'Studio 會上傳我的文件嗎？', answer: '不會。Studio 透過 WebAssembly 在瀏覽器中轉換支援的檔案。若要直接處理網頁網址，請使用 CLI 或 MCP 伺服器。' },
      { question: 'Anymd Pro 多了哪些功能？', answer: '在本機 CLI 或 MCP 伺服器使用 Pro，即可查證 PDF 引文出自哪一頁、哪個位置，或擷取影片影格作為佐證。' },
    ],
  },
};
export const homeCopy = expand<typeof home.en>(home, t => ({
  title:t.title, accent:t.accent, summary:t.summary, tryStudio:t.tryStudio, getPro:t.getPro, openStudio:t.openStudio,
  workflow:'01 / ANYMD', workflowTitle:t.title, workflowAccent:t.accent, copied:t.copied,
  steps:[[t.convert, t.summary], [t.offline, t.local], [t.verifySource, t.intro]],
  questions:[{ question:t.how, answer:t.local }, { question:t.when, answer:t.intro }],
  faq:t.faq, seePrice:t.getPro, proTitle:t.claim, proDetail:t.intro + ' ' + t.oneTime,
}));

const billing = (text: string) => ({ text, href: '/billing' } as const);
const support = { text: 'hi@sylphx.com', href: 'mailto:hi@sylphx.com' } as const;
const terms = (lang: Locale) => ({ text: strings[lang].proTerms, href: '/legal/pro-terms' } as const);

const plans = {
  en: {
    title: 'Pricing', description: 'Compare free local Markdown conversion with Anymd Pro: one payment for PDF quote verification and exact video-frame citations.', eyebrow: 'PLANS / 01', heading: 'Open source first.',
    intro: 'Convert documents for free. Add Pro when you need to show exactly where a quote or video frame came from.',
    cancelled: 'Checkout was closed. No changes were made to your plan.', recover: 'Link a legacy purchase',
    free: 'Free OSS', freeLabel: 'CORE TOOLKIT', freeDetails: 'MIT licensed. Run locally, with no account or API key.', install: 'Install MCP / CLI',
    pro: 'Anymd Pro', proLabel: 'SOURCE VERIFICATION', oneTime: 'Tax included. Pay once; no subscription.',
    termsBefore: 'See the ', termsAfter: ' for licence, delivery and cancellation details.',
    consent: consentText + ' This applies to the 14-day right to cancel where available. Your other statutory rights are unaffected.',
    claim: 'Verify a PDF quote on the original page.', claimPrice: (price: string) => `${price} once.`,
    diffFree: 'Converts PDF and Office files to Markdown.', diffPro: 'Checks quotes in your own PDFs locally, in the CLI or MCP server.',
    freeFeatures: ['PDF, Office, EPUB, web and media conversion', 'Command-line tools and MCP server', 'Page boundaries and structured Markdown'],
    proFeatures: ['Everything in Free OSS', 'PDF cite-check with exact page & bounding-box proof', 'Hashed video-frame timeline extraction & citations', 'Works offline after activation on each machine'],
    faq: 'Frequently asked questions', costQuestion: 'How much does Anymd Pro cost?',
    costAnswer: (price: string) => `Anymd Pro costs ${price} once, including tax. There is no subscription. You can select another supported currency before checkout.`,
    questions: [
      { question: 'How do I activate Pro?', answer: 'Sign in and pay securely. For first-time activation on each machine, run anymd login and sign in with the same account in your browser. This activates Pro for the CLI and MCP server.' },
      { question: 'What can I do for free?', answer: 'Convert supported documents in Studio or use the open-source CLI and MCP server for local conversion. No account or API key is needed.' },
      { question: 'What does Pro add to the CLI and MCP server?', answer: 'Pro can verify PDF quotes against the exact page and location, and find and cite exact video frames. These tools run locally.' },
      {
        question: 'Does Anymd upload my documents? Can I use Pro offline?',
        answer: 'Studio converts files in your browser without uploading them. The CLI and MCP server process documents locally unless you explicitly choose a remote provider. Once you activate Pro on a machine, you can use its local Pro features offline.',
      },
      {
        question: 'Does Pro include updates? Where can I get an invoice or request a refund?',
        answer: [
          'The licence covers one person for 100 calendar years from issue, including future releases with Pro features. Sign in and open ', billing('Billing'), ' for invoices. ',
          'If you consent to immediate supply at checkout, you lose any 14-day cancellation right when your licence token is delivered. Without that consent, you can cancel within 14 days of purchase as the law provides. ',
          'If Pro does not work as described and we cannot fix it, email ', support, '. We will put it right or refund you. A refund ends your licence. Stop using and delete the token. See the ', terms('en'), '. Your statutory rights still apply.',
        ],
      },
    ],
  },
  'zh-TW': {
    title: '方案與定價', description: '比較 Anymd 免費轉檔與 Pro 買斷方案。升級後可查證 PDF 引文的確切位置，並引用影片影格。', eyebrow: '方案 / 01', heading: '免費轉檔，按需升級',
    intro: '轉換文件不用付費。需要指出引文的確切位置，或引用影片中的特定影格時，再升級至 Pro。',
    cancelled: '你已離開結帳畫面，方案並未變更。', recover: '連結先前的購買紀錄',
    free: '免費版', freeLabel: '開放原始碼', freeDetails: '採用 MIT 授權。在本機執行，不需要帳號或 API 金鑰。', install: '安裝 MCP／CLI',
    pro: 'Anymd Pro', proLabel: '來源查證', oneTime: '價格已含稅，一次付清，不必訂閱。',
    termsBefore: '詳閱 ', termsAfter: '以了解授權、交付與取消說明。',
    consent: '我要求在付款後立即取得授權。我了解，授權一旦交付，我將喪失取消這筆交易及據此要求退款的權利。這適用於依法享有 14 天取消權的情況，不影響我的其他法定權利。',
    claim: '在原始頁面核對 PDF 引文。', claimPrice: (price: string) => `${price} 一次付清。`,
    diffFree: '把 PDF 和 Office 文件轉成 Markdown。', diffPro: '用 CLI 或 MCP 伺服器，在本機核對你自己的 PDF 引文。',
    freeFeatures: ['轉換 PDF、Office 文件、EPUB、網頁和媒體檔案', '命令列工具與 MCP 伺服器', '保留分頁與 Markdown 結構'],
    proFeatures: ['包含免費版的所有功能', '核對 PDF 引文的頁碼與頁面上的精確位置', '擷取影片時間軸，引用影格並保留雜湊值', '在各台裝置啟用後皆可離線使用'],
    faq: '常見問題', costQuestion: 'Anymd Pro 要多少錢？',
    costAnswer: (price: string) => `Anymd Pro 的買斷價格為 ${price}，已含稅，不必訂閱。你可以在結帳前改用其他支援的幣別。`,
    questions: [
      { question: '如何啟用 Pro？', answer: '登入並付款。首次在每台裝置啟用 Pro 時，請執行 anymd login，再以購買時的同一個帳號在瀏覽器登入，即可啟用 CLI 和 MCP 伺服器的 Pro 功能。' },
      { question: '免費版可以做什麼？', answer: '你可以在 Studio 轉換支援的文件，也可以用開放原始碼的 CLI 和 MCP 伺服器在本機轉檔。不需要帳號或 API 金鑰。' },
      { question: 'CLI 和 MCP 伺服器的 Pro 版多了哪些功能？', answer: 'Pro 能核對 PDF 引文出自哪一頁、哪個位置，也能找出並引用影片中的確切影格。這些工具都在本機執行。' },
      {
        question: 'Anymd 會上傳我的文件嗎？Pro 可以離線使用嗎？',
        answer: 'Studio 在瀏覽器中轉檔，不會上傳檔案。CLI 和 MCP 伺服器會在本機處理文件，除非你主動選用遠端服務。每台裝置啟用 Pro 後，就能離線使用 Pro 的本機功能。',
      },
      {
        question: 'Pro 買斷後還能更新嗎？要去哪裡查看發票或申請退款？',
        answer: [
          '授權限一人使用，自核發日起有效期為 100 個曆年，適用於日後仍提供 Pro 功能的版本。登入後可前往', billing('帳務頁面'), '查看發票。',
          '若在結帳時同意立即交付，收到授權權杖時即喪失原可享有的 14 天取消權。若未同意，可依法在購買後 14 天內取消。',
          '若 Pro 不符說明且我們無法修復，請寄信至 ', support, '。我們會提供補救或退款。退款後授權終止，請停止使用並刪除權杖。詳見 ', terms('zh-TW'), '。你的法定權利不受影響。',
        ],
      },
    ],
  },
} satisfies Record<'en' | 'zh-TW', { questions: readonly Question[] } & Record<string, unknown>>;

// Share the funnel labels, but require complete plan and FAQ copy rather than
// filling missing purchase disclosures from the English page.
type Plan = Omit<typeof plans.en, 'questions'> & { questions: readonly Question[] };
type Details = Pick<Plan, 'recover' | 'install' | 'claimPrice' | 'diffFree' | 'diffPro' | 'proFeatures' | 'termsBefore' | 'termsAfter' | 'consent'> & {
  freeFeatures: [formats: string, localTools: string, structure: string];
  currencyChoice: string;
  privacy: Question;
  licence: Question;
};

function localizedPlan(lang: keyof typeof extra, details: Details): Plan {
  const t = extra[lang];
  const { currencyChoice, privacy, licence, ...card } = details;
  const [, localTools] = card.freeFeatures;
  return {
    title: strings[lang].pricing, description: t.intro, eyebrow: strings[lang].pricing, heading: t.heading,
    intro: t.intro, cancelled: t.cancelled, free: t.free, freeLabel: 'MIT', freeDetails: t.local,
    pro: 'Anymd Pro', proLabel: t.verifySource, oneTime: t.oneTime, claim: t.claim, ...card,
    faq: t.faq, costQuestion: t.cost, costAnswer: price => `${price} · ${t.oneTime} ${currencyChoice}`,
    questions: [
      { question: t.activate, answer: t.instructions },
      { question: t.how, answer: `${t.local} ${localTools}` },
      { question: t.when, answer: card.diffPro },
      privacy, licence,
    ],
  };
}

export const pricingCopy = {
  ...plans,
  es: localizedPlan('es', {
    recover: 'Vincular una compra anterior', install: 'Instalar MCP / CLI', claimPrice: price => `Pago único de ${price}.`,
    termsBefore: '', termsAfter: ': licencia, entrega y desistimiento.',
    consent: 'Solicito la entrega de la licencia inmediatamente después de pagar. Entiendo que, al recibirla, pierdo el derecho de desistimiento de 14 días, si procede, y al reembolso por ese motivo. Conservo mis demás derechos legales.',
    diffFree: 'Convierte archivos PDF y Office a Markdown.', diffPro: 'Comprueba citas de PDF y localiza fotogramas de vídeo en tu equipo con la CLI o el servidor MCP.',
    freeFeatures: ['Conversión de PDF, Office, EPUB, páginas web y archivos multimedia', 'También puedes usar la CLI y el servidor MCP de código abierto sin cuenta ni clave de API.', 'Separación de páginas y Markdown estructurado'],
    proFeatures: ['Todo lo de la versión gratuita', 'Verificación de citas con página y posición exactas en el PDF', 'Extracción de la secuencia de fotogramas y citas con huella digital', 'Uso sin conexión tras activar Pro en cada equipo'],
    currencyChoice: 'Puedes elegir otra moneda admitida antes de pagar.',
    privacy: { question: '¿Se suben mis archivos? ¿Puedo usar Pro sin conexión?', answer: 'El estudio convierte en el navegador sin subir archivos. La CLI y el servidor MCP procesan los archivos en tu equipo salvo que elijas un proveedor remoto. Tras activar Pro en cada equipo, sus funciones locales se pueden usar sin conexión.' },
    licence: { question: '¿Qué versiones cubre la licencia? ¿Cómo obtengo facturas, cancelo o solicito un reembolso?', answer: [
      'La licencia es para una persona y dura 100 años naturales desde su emisión. Cubre las versiones futuras que incluyan las funciones Pro. Inicia sesión y consulta tus facturas en ', billing('Facturación'), '. ',
      'Si aceptas la entrega inmediata al pagar, pierdes el derecho de desistimiento de 14 días, cuando corresponda, al recibir el código de licencia. Sin ese consentimiento, puedes desistir en los 14 días siguientes a la compra según la ley. ',
      'Si Pro no funciona como se describe y no podemos repararlo, escribe a ', support, '. Te ofreceremos una solución o un reembolso. El reembolso pone fin a la licencia. Deja de usar el código y elimínalo. Consulta las ', terms('es'), '. Se mantienen tus derechos legales.',
    ] },
  }),
  fr: localizedPlan('fr', {
    recover: 'Associer un achat antérieur', install: 'Installer MCP / CLI', claimPrice: price => `${price} en une fois.`,
    termsBefore: '', termsAfter: ' : licence, livraison et rétractation.',
    consent: 'Je demande la livraison de ma licence dès le paiement. Je comprends que sa livraison me fait perdre, le cas échéant, mon droit de rétractation de 14 jours et le remboursement à ce titre. Mes autres droits légaux restent inchangés.',
    diffFree: 'Convertissez des fichiers PDF et Office en Markdown.', diffPro: 'Vérifiez les citations de PDF et retrouvez des images vidéo en local avec la CLI ou le serveur MCP.',
    freeFeatures: ['Conversion de PDF, documents Office, EPUB, pages web et fichiers multimédias', 'Vous pouvez aussi utiliser la CLI et le serveur MCP libres sans compte ni clé API.', 'Séparation des pages et Markdown structuré'],
    proFeatures: ['Toutes les fonctions gratuites', 'Vérification des citations avec page et position exactes dans le PDF', 'Extraction de la chronologie vidéo et citation des images avec empreinte numérique', 'Utilisation hors ligne après activation sur chaque appareil'],
    currencyChoice: 'Vous pouvez choisir une autre devise prise en charge avant de payer.',
    privacy: { question: 'Mes fichiers sont-ils envoyés en ligne ? Pro fonctionne-t-il hors ligne ?', answer: 'Le studio convertit les fichiers dans votre navigateur sans les envoyer. La CLI et le serveur MCP traitent vos documents en local, sauf si vous choisissez un service distant. Après activation sur chaque appareil, les fonctions locales de Pro sont accessibles hors ligne.' },
    licence: { question: 'Quelles mises à jour sont incluses ? Comment obtenir une facture, me rétracter ou demander un remboursement ?', answer: [
      'La licence est valable pour une personne pendant 100 années civiles à compter de son émission. Elle couvre les futures versions qui incluent les fonctions Pro. Connectez-vous et consultez vos factures dans ', billing('Facturation'), '. ',
      'Si vous acceptez la livraison immédiate lors du paiement, vous perdez votre éventuel droit de rétractation de 14 jours à la réception du jeton de licence. Sans cet accord, vous pouvez vous rétracter dans les 14 jours suivant l’achat, conformément à la loi. ',
      'Si Pro ne fonctionne pas comme annoncé et que nous ne pouvons pas le réparer, écrivez à ', support, '. Nous proposerons une solution ou un remboursement. Le remboursement met fin à la licence. Cessez d’utiliser le jeton et supprimez-le. Consultez les ', terms('fr'), '. Vos droits légaux restent inchangés.',
    ] },
  }),
  de: localizedPlan('de', {
    recover: 'Früheren Kauf verknüpfen', install: 'MCP / CLI installieren', claimPrice: price => `Einmalig ${price}.`,
    termsBefore: '', termsAfter: ' zu Lizenz, Lieferung und Widerruf.',
    consent: 'Ich verlange die Lieferung der Lizenz sofort nach Zahlung. Mir ist bewusst, dass ich mit der Lieferung ein etwaiges 14-tägiges Widerrufsrecht und den damit verbundenen Erstattungsanspruch verliere. Meine sonstigen gesetzlichen Rechte bleiben unberührt.',
    diffFree: 'Wandle PDF- und Office-Dateien in Markdown um.', diffPro: 'Prüfe PDF-Zitate und finde einzelne Videobilder lokal mit der CLI oder dem MCP-Server.',
    freeFeatures: ['PDFs, Office-Dateien, EPUBs, Webseiten und Medien konvertieren', 'Du kannst auch die quelloffene CLI und den MCP-Server ohne Konto oder API-Schlüssel nutzen.', 'Seitenumbrüche und strukturiertes Markdown'],
    proFeatures: ['Alle kostenlosen Funktionen', 'PDF-Zitate mit genauer Seitenangabe und Position prüfen', 'Videozeitachse extrahieren und Einzelbilder mit Hashwert zitieren', 'Nach der Aktivierung auf jedem Gerät offline nutzbar'],
    currencyChoice: 'Vor dem Bezahlen kannst du eine andere unterstützte Währung wählen.',
    privacy: { question: 'Werden meine Dateien hochgeladen? Kann ich Pro offline nutzen?', answer: 'Studio konvertiert Dateien im Browser ohne Upload. CLI und MCP-Server verarbeiten sie lokal, sofern du keinen externen Dienst auswählst. Nach der Aktivierung auf dem jeweiligen Gerät kannst du die lokalen Pro-Funktionen offline nutzen.' },
    licence: { question: 'Welche Updates sind enthalten? Wo finde ich Rechnungen, wie widerrufe ich oder beantrage eine Erstattung?', answer: [
      'Die Lizenz gilt ab Ausstellung für eine Person und 100 Kalenderjahre. Sie umfasst künftige Versionen mit Pro-Funktionen. Melde dich an. Deine Rechnungen findest du unter ', billing('Abrechnung'), '. ',
      'Stimmst du beim Kauf der sofortigen Lieferung zu, erlischt ein etwaiges 14-tägiges Widerrufsrecht mit Lieferung des Lizenztokens. Ohne diese Zustimmung kannst du den Kauf nach Maßgabe des Gesetzes innerhalb von 14 Tagen widerrufen. ',
      'Funktioniert Pro nicht wie beschrieben und können wir den Fehler nicht beheben, schreibe an ', support, '. Wir schaffen Abhilfe oder erstatten den Kaufpreis. Mit der Erstattung endet die Lizenz. Nutze das Token nicht mehr und lösche es. Siehe ', terms('de'), '. Deine gesetzlichen Rechte bleiben unberührt.',
    ] },
  }),
  it: localizedPlan('it', {
    recover: 'Collega un acquisto precedente', install: 'Installa MCP / CLI', claimPrice: price => `${price} una sola volta.`,
    termsBefore: '', termsAfter: ': licenza, consegna e recesso.',
    consent: 'Chiedo la consegna della licenza subito dopo il pagamento. Capisco che alla consegna perdo il diritto di recesso di 14 giorni, ove previsto, e al rimborso per tale motivo. Gli altri diritti previsti dalla legge restano invariati.',
    diffFree: 'Converti file PDF e Office in Markdown.', diffPro: 'Verifica citazioni nei PDF e individua fotogrammi video in locale con la CLI o il server MCP.',
    freeFeatures: ['Conversione di PDF, documenti Office, EPUB, pagine web e file multimediali', 'Puoi anche usare la CLI e il server MCP open source senza account né chiave API.', 'Separazione delle pagine e Markdown strutturato'],
    proFeatures: ['Tutte le funzioni gratuite', 'Verifica delle citazioni con pagina e posizione esatte nel PDF', 'Estrazione della sequenza video e citazioni dei fotogrammi con hash', 'Uso offline dopo l’attivazione su ogni dispositivo'],
    currencyChoice: 'Prima di pagare puoi scegliere un’altra valuta supportata.',
    privacy: { question: 'I miei file vengono caricati online? Posso usare Pro offline?', answer: 'Studio converte i file nel browser senza caricarli online. La CLI e il server MCP elaborano i documenti in locale, a meno che tu non scelga un servizio remoto. Dopo aver attivato Pro su ciascun dispositivo puoi usarne le funzioni locali offline.' },
    licence: { question: 'Quali aggiornamenti sono inclusi? Come ottengo una fattura, recedo o chiedo un rimborso?', answer: [
      'La licenza vale per una persona per 100 anni solari dalla data di emissione e copre le versioni future che includono le funzioni Pro. Accedi e consulta le fatture in ', billing('Fatturazione'), '. ',
      'Se al pagamento acconsenti alla consegna immediata, alla ricezione del token di licenza perdi il diritto di recesso di 14 giorni, ove previsto. Senza tale consenso puoi recedere entro 14 giorni dall’acquisto come previsto dalla legge. ',
      'Se Pro non funziona come descritto e non possiamo correggere il problema, scrivi a ', support, '. Ti offriremo una soluzione o un rimborso. Il rimborso termina la licenza. Smetti di usare il token ed eliminalo. Consulta le ', terms('it'), '. I tuoi diritti di legge restano invariati.',
    ] },
  }),
  'pt-BR': localizedPlan('pt-BR', {
    recover: 'Vincular compra anterior', install: 'Instalar MCP / CLI', claimPrice: price => `Pagamento único de ${price}.`,
    termsBefore: '', termsAfter: ': licença, entrega e cancelamento.',
    consent: 'Solicito a entrega da licença imediatamente após o pagamento. Entendo que, ao recebê-la, perco o direito de cancelar em 14 dias, quando aplicável, e de obter reembolso por esse motivo. Meus demais direitos legais ficam preservados.',
    diffFree: 'Converta arquivos PDF e Office em Markdown.', diffPro: 'Confira citações em PDFs e encontre quadros de vídeo no seu dispositivo com a CLI ou o servidor MCP.',
    freeFeatures: ['Conversão de PDF, Office, EPUB, páginas da web e mídia', 'Você também pode usar a CLI e o servidor MCP de código aberto sem conta nem chave de API.', 'Divisões de página e Markdown estruturado'],
    proFeatures: ['Todos os recursos gratuitos', 'Verificação de citações com página e posição exatas no PDF', 'Extração da linha do tempo e citações de quadros de vídeo com hash', 'Uso offline após a ativação em cada dispositivo'],
    currencyChoice: 'Você pode escolher outra moeda disponível antes de pagar.',
    privacy: { question: 'Meus arquivos são enviados para um servidor? Posso usar o Pro offline?', answer: 'O Estúdio converte no navegador sem enviar arquivos. A CLI e o servidor MCP processam os documentos localmente, a menos que você escolha um serviço remoto. Depois da ativação em cada dispositivo, os recursos locais do Pro funcionam offline.' },
    licence: { question: 'Quais atualizações estão incluídas? Como vejo faturas, cancelo ou peço reembolso?', answer: [
      'A licença vale para uma pessoa por 100 anos civis a partir da emissão e cobre versões futuras que incluam os recursos Pro. Entre na sua conta e consulte as faturas em ', billing('Cobrança'), '. ',
      'Se aceitar a entrega imediata ao pagar, você perde o direito de cancelar em 14 dias, quando aplicável, assim que receber o token de licença. Sem esse consentimento, você pode cancelar em até 14 dias após a compra, conforme a lei. ',
      'Se o Pro não funcionar como descrito e não pudermos corrigir o problema, escreva para ', support, '. Vamos oferecer uma solução ou um reembolso. O reembolso encerra a licença. Pare de usar o token e exclua-o. Consulte os ', terms('pt-BR'), '. Seus direitos legais continuam valendo.',
    ] },
  }),
  ja: localizedPlan('ja', {
    recover: '以前の購入を紐付ける', install: 'MCP / CLI をインストール', claimPrice: price => `買い切り ${price}`,
    termsBefore: 'ライセンス、提供方法、キャンセルについては', termsAfter: 'をご覧ください。',
    consent: '支払い後すぐにライセンスを受け取ることを希望します。提供を受けると、該当する場合の 14 日間のキャンセル権と、それに基づく返金の権利を失うことを理解しています。その他の法定の権利には影響しません。',
    diffFree: 'PDF や Office ファイルを Markdown に変換します。', diffPro: 'CLI または MCP サーバーで、PDF の引用箇所や動画のフレームを端末上で確認できます。',
    freeFeatures: ['PDF、Office、EPUB、ウェブページ、メディアの変換', 'オープンソースの CLI と MCP サーバーもアカウントや API キーなしで使えます。', 'ページ区切りと Markdown の構造を保持'],
    proFeatures: ['無料版の全機能', 'PDF の引用文をページと正確な位置で照合', '動画のタイムラインを抽出し、ハッシュ付きでフレームを引用', '各端末で有効化した後はオフラインで利用可能'],
    currencyChoice: 'お支払い前に他の対応通貨を選択できます。',
    privacy: { question: 'ファイルはアップロードされますか？Pro はオフラインで使えますか？', answer: 'スタジオはファイルをアップロードせずにブラウザー内で変換します。CLI と MCP サーバーは外部サービスを選ばない限り端末上で処理します。各端末で有効化した後は、Pro のローカル機能をオフラインで使えます。' },
    licence: { question: '更新は含まれますか？請求書の確認、キャンセル、返金の依頼はどうすればよいですか？', answer: [
      'ライセンスは 1 人用で、発行日から 100 暦年間有効です。今後のバージョンでも Pro 機能が含まれていれば利用できます。請求書はログイン後に', billing('請求情報'), 'でご確認ください。',
      '購入時に即時提供に同意すると、ライセンストークンの受け取り時点で、該当する場合の 14 日間のキャンセル権を失います。同意せずに購入した場合は、法令の定めに従い購入から 14 日以内にキャンセルできます。',
      'Pro が説明どおりに動作せず、当社で修正できない場合は ', support, ' までご連絡ください。代替の解決策をご案内するか、返金いたします。返金によりライセンスは終了します。トークンの使用をやめ、削除してください。詳しくは', terms('ja'), 'をご覧ください。法定の権利は保護されます。',
    ] },
  }),
  ko: localizedPlan('ko', {
    recover: '이전 구매 연결', install: 'MCP / CLI 설치', claimPrice: price => `${price} 일시불`,
    termsBefore: '라이선스, 제공 및 취소에 관한 자세한 내용은 ', termsAfter: '을 확인하세요.',
    consent: '결제 직후 라이선스를 제공해 주세요. 라이선스를 받으면 해당되는 경우 14일 이내에 취소할 권리와 그에 따른 환불 권리를 잃는다는 점을 이해합니다. 그 밖의 법적 권리에는 영향이 없습니다.',
    diffFree: 'PDF와 Office 파일을 Markdown으로 변환합니다.', diffPro: 'CLI 또는 MCP 서버로 기기에서 PDF 인용문을 확인하고 동영상 프레임을 찾습니다.',
    freeFeatures: ['PDF, Office, EPUB, 웹페이지 및 미디어 변환', '오픈 소스 CLI와 MCP 서버도 계정이나 API 키 없이 사용할 수 있습니다.', '페이지 구분과 Markdown 구조 유지'],
    proFeatures: ['무료 버전의 모든 기능', '정확한 페이지와 위치로 PDF 인용문 검증', '동영상 타임라인 추출 및 해시가 포함된 프레임 인용', '각 기기에서 활성화 후 오프라인 사용 가능'],
    currencyChoice: '결제 전에 지원되는 다른 통화를 선택할 수 있습니다.',
    privacy: { question: '파일을 업로드하나요? Pro를 오프라인으로 사용할 수 있나요?', answer: '스튜디오는 업로드 없이 브라우저에서 변환합니다. 원격 서비스를 선택하지 않는 한 CLI와 MCP 서버는 기기에서 문서를 처리합니다. 각 기기에서 활성화한 후에는 Pro의 로컬 기능을 오프라인으로 사용할 수 있습니다.' },
    licence: { question: '업데이트가 포함되나요? 청구서 확인, 취소 및 환불 요청은 어떻게 하나요?', answer: [
      '라이선스는 1인용이며 발급일부터 역년 기준 100년간 유효합니다. 향후 Pro 기능이 포함된 버전에서도 사용할 수 있습니다. 로그인 후 ', billing('결제 관리'), '에서 청구서를 확인하세요. ',
      '결제 시 즉시 제공에 동의하면 라이선스 토큰을 받는 시점에 관련 법에 따른 14일 이내 취소권을 잃습니다. 동의 없이 구매했다면 법이 정하는 바에 따라 구매 후 14일 이내에 취소할 수 있습니다. ',
      'Pro가 설명대로 작동하지 않고 저희가 고칠 수 없는 경우 ', support, '으로 문의하세요. 해결책을 제공하거나 환불해 드립니다. 환불되면 라이선스가 종료되므로 토큰 사용을 중단하고 삭제하세요. 자세한 내용은 ', terms('ko'), '을 참조하세요. 법적 권리는 보장됩니다.',
    ] },
  }),
  'zh-CN': localizedPlan('zh-CN', {
    recover: '关联之前的购买记录', install: '安装 MCP / CLI', claimPrice: price => `${price} 一次付清`,
    termsBefore: '查看 ', termsAfter: '，了解许可、交付与取消详情。',
    consent: '我要求在付款后立即获得许可。我了解，收到许可后，我将失去原本适用的 14 天取消权及以此为由申请退款的权利。其他法定权利不受影响。',
    diffFree: '将 PDF 和 Office 文件转换为 Markdown。', diffPro: '通过 CLI 或 MCP 服务器在本机核对 PDF 引文并定位视频帧。',
    freeFeatures: ['转换 PDF、Office 文件、EPUB、网页和媒体文件', '也可以使用开源的 CLI 和 MCP 服务器，无需账号或 API 密钥。', '保留分页和 Markdown 结构'],
    proFeatures: ['免费版的所有功能', '核对 PDF 引文的页码和准确位置', '提取视频时间线并引用带哈希值的视频帧', '在每台设备上激活后即可离线使用'],
    currencyChoice: '付款前可以选择其他支持的货币。',
    privacy: { question: '会上传我的文件吗？Pro 可以离线使用吗？', answer: '工作室在浏览器内转换文件，不会上传。除非你主动选择远程服务，否则 CLI 和 MCP 服务器都在本机处理文档。在每台设备上激活后，即可离线使用 Pro 的本地功能。' },
    licence: { question: 'Pro 包含更新吗？如何查看发票、取消购买或申请退款？', answer: [
      '许可仅供一人使用，自签发之日起有效期为 100 个日历年，适用于今后仍包含 Pro 功能的版本。登录后可在', billing('账单页面'), '查看发票。',
      '如果结账时同意立即交付，收到许可令牌时即失去原本适用的 14 天取消权。未经此项同意购买的，可依法在购买后 14 天内取消。',
      '如果 Pro 的功能与说明不符且我们无法修复，请联系 ', support, '。我们会提供补救措施或退款。退款后许可终止，请停止使用并删除令牌。详情请查看 ', terms('zh-CN'), '。你的法定权利不受影响。',
    ] },
  }),
} satisfies Record<Locale, Plan>;
