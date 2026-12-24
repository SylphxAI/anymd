import { ScanLine, ShieldCheck } from 'lucide-solid';
import { CampaignLink } from '@/lib/attribution-link';
import type { Locale } from '@/lib/marketing-locale';
import { PdfQuoteCrop } from './studio/pdf-quote-crop';
import proof from './studio/sample-cite-proof.json';
import frame from './pro-demo-frame.png';

// Decoded from public/demo.mp4 with the render_frame trim/scale/showinfo
// filter (stream 0, time base 1/12800). Requesting 4.001 s yields PTS 51328.
const frameSha256 = '06e5b9de39fc6fbe945bce346f75c413092628b99ae1ba254e8a6098d9ba58a1';

type ProofCopy = {
  crop: string;
  verified: string;
  recorded: string;
  page: string;
  inspect: string;
  heading: string;
  video: string;
  frame: string;
  alt: string;
  detail: string;
};

const copy: Record<Locale, ProofCopy> = {
  en: {
    crop: `Page ${proof.page} of the sample PDF with “${proof.quote}” boxed`,
    verified: 'Exact quote verified', recorded: 'Recorded on ', page: `page ${proof.page}`,
    inspect: 'Inspect citation proof', heading: 'Video frames too',
    video: 'VIDEO', frame: 'Decoded video frame',
    alt: 'Actual frame decoded from the Anymd demo at 4.010 seconds',
    detail: 'First decodable frame at or after 4.001 s.',
  },
  es: {
    crop: `Página ${proof.page} del PDF de ejemplo con «${proof.quote}» enmarcado`,
    verified: 'Cita textual verificada', recorded: 'Fuente: ', page: `página ${proof.page}`,
    inspect: 'Ver la prueba de la cita', heading: 'También puedes citar fotogramas',
    video: 'VÍDEO', frame: 'Fotograma decodificado',
    alt: 'Fotograma real de la demostración de Anymd decodificado a los 4,010 segundos',
    detail: 'Primer fotograma decodificable a partir de los 4,001 s.',
  },
  fr: {
    crop: `Page ${proof.page} du PDF d’exemple avec la citation « ${proof.quote} » encadrée`,
    verified: 'Citation vérifiée mot pour mot', recorded: 'Source : ', page: `page ${proof.page}`,
    inspect: 'Voir la preuve de citation', heading: 'Citez aussi des images vidéo',
    video: 'VIDÉO', frame: 'Image vidéo décodée',
    alt: 'Image réelle de la démo Anymd décodée à 4,010 secondes',
    detail: 'Première image décodable à partir de 4,001 s.',
  },
  de: {
    crop: `Seite ${proof.page} der Beispiel-PDF mit dem eingerahmten Zitat „${proof.quote}“`,
    verified: 'Wortlaut bestätigt', recorded: 'Quelle: ', page: `Seite ${proof.page}`,
    inspect: 'Zitiernachweis ansehen', heading: 'Auch Videobilder zitieren',
    video: 'VIDEO', frame: 'Dekodiertes Videobild',
    alt: 'Originalbild aus dem Anymd-Demovideo, bei 4,010 Sekunden dekodiert',
    detail: 'Erstes dekodierbares Bild ab 4,001 s.',
  },
  it: {
    crop: `Pagina ${proof.page} del PDF di esempio con la citazione «${proof.quote}» in un riquadro`,
    verified: 'Citazione verificata parola per parola', recorded: 'Fonte: ', page: `pagina ${proof.page}`,
    inspect: 'Vedi la prova della citazione', heading: 'Puoi citare anche i fotogrammi',
    video: 'VIDEO', frame: 'Fotogramma decodificato',
    alt: 'Fotogramma reale della demo di Anymd decodificato a 4,010 secondi',
    detail: 'Primo fotogramma decodificabile a partire da 4,001 s.',
  },
  'pt-BR': {
    crop: `Página ${proof.page} do PDF de exemplo com a citação “${proof.quote}” destacada em um retângulo`,
    verified: 'Citação literal verificada', recorded: 'Fonte: ', page: `página ${proof.page}`,
    inspect: 'Ver comprovação da citação', heading: 'Cite também quadros de vídeo',
    video: 'VÍDEO', frame: 'Quadro de vídeo decodificado',
    alt: 'Quadro real da demonstração do Anymd decodificado aos 4,010 segundos',
    detail: 'Primeiro quadro decodificável a partir de 4,001 s.',
  },
  ja: {
    crop: `サンプル PDF の ${proof.page} ページ目。引用文「${proof.quote}」を枠で囲んでいます。`,
    verified: '引用文の完全一致を確認済み', recorded: '記録元：', page: `${proof.page} ページ目`,
    inspect: '引用の根拠を確認', heading: '動画のフレームも引用できます',
    video: '動画', frame: 'デコードしたフレーム',
    alt: 'Anymd のデモ動画の 4.010 秒時点で実際にデコードしたフレーム',
    detail: '4.001 秒以降で最初にデコードできるフレームです。',
  },
  ko: {
    crop: `예제 PDF의 ${proof.page}페이지에서 “${proof.quote}” 인용문을 사각형으로 표시한 모습`,
    verified: '인용문이 원문과 정확히 일치함', recorded: '출처: ', page: `${proof.page}페이지`,
    inspect: '인용 근거 확인', heading: '동영상 프레임도 인용할 수 있습니다',
    video: '동영상', frame: '디코딩한 동영상 프레임',
    alt: 'Anymd 데모 동영상의 4.010초 지점에서 실제로 디코딩한 프레임',
    detail: '4.001초부터 디코딩할 수 있는 첫 번째 프레임입니다.',
  },
  'zh-TW': {
    crop: `sample.pdf 第 ${proof.page} 頁。「${proof.quote}」的引文以方框標示。`,
    verified: '引文已逐字核對', recorded: '錄製自 ', page: `第 ${proof.page} 頁`,
    inspect: '查看引文座標', heading: '影片也能引用',
    video: 'VIDEO', frame: '帶有時間戳的影格',
    alt: '示範影片在 4.010 秒時解碼的實際影格',
    detail: '請求 4.001 秒，取得其後第一個可解碼影格。',
  },
  'zh-CN': {
    crop: `sample.pdf 第 ${proof.page} 页。引文“${proof.quote}”已用方框标出。`,
    verified: '引文已逐字核对', recorded: '录制自 ', page: `第 ${proof.page} 页`,
    inspect: '查看引文坐标', heading: '视频帧也能引用',
    video: '视频', frame: '解码后的视频帧',
    alt: '从 Anymd 演示视频的 4.010 秒处解码得到的实际画面',
    detail: '从 4.001 秒开始，取第一个可解码的视频帧。',
  },
};

/** The recorded cite_check crop of the published sample.pdf, shown next to Buy. */
export function PdfQuoteEvidence(props: { locale: Locale }) {
  const t = () => copy[props.locale];
  return <figure class="pdf-evidence">
    <div class="pdf-evidence-crop"><PdfQuoteCrop label={t().crop} /></div>
    <figcaption>
      <span class="pdf-evidence-verdict"><ShieldCheck size={15} aria-hidden="true" />{t().verified}</span>
      <span>{t().recorded}<a href={`/samples/sample.pdf#page=${proof.page}`} class="inline-link">sample.pdf</a> · {t().page}</span>
    </figcaption>
  </figure>;
}

/** The PDF hash and the Studio replay of the same recorded result. */
export function PdfQuoteEvidenceDetails(props: { locale: Locale }) {
  return <div class="pdf-evidence-more">
    <details class="proof-hash"><summary>PDF SHA-256</summary><code>{proof.sha256}</code></details>
    <CampaignLink href="/studio?sample=pdf#studio-cite-heading" class="inline-link">{copy[props.locale].inspect}</CampaignLink>
  </div>;
}

export function ProProof(props: { locale: Locale }) {
  const t = () => copy[props.locale];
  return <section class="pro-proof" aria-labelledby="pro-proof-title">
    <h3 id="pro-proof-title"><ScanLine size={18} aria-hidden="true" />{t().heading}</h3>
    <figure class="proof-tile proof-tile-row">
      <div class="proof-image proof-video"><img src={frame} width="1078" height="644" loading="lazy" alt={t().alt} /></div>
      <figcaption><span class="eyebrow">{t().video}</span><strong>{t().frame}</strong></figcaption>
      <p><a href="/demo.mp4#t=4.010" class="inline-link">demo.mp4</a> · <time datetime="PT4.010S">4.010 s</time></p>
      <p class="proof-detail">{t().detail}</p>
      <details class="proof-hash"><summary>PNG SHA-256</summary><code>{frameSha256}</code></details>
    </figure>
  </section>;
}
