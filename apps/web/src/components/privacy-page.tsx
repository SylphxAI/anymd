import { PageMeta } from './page-meta';

export function Privacy() {
  return <section class="wrap page-shell"><article class="prose">
    <PageMeta title="Privacy" canonical="/privacy" description="What Anymd collects when you visit the website, use the local converter, or buy Pro." />
    <h1>Privacy</h1>
    <p>Updated 23 December 2026.</p>
    <p><strong>Sylphx Limited</strong> (company number 16438428, 128 City Road, London EC1V 2NX, United Kingdom) controls the personal data described here. Contact <a href="mailto:legal@sylphx.com">legal@sylphx.com</a> or +44 7537 188 188.</p>
    <h2>Your documents</h2>
    <p>Studio converts files in your browser. It does not upload them. The local CLI and MCP tools do not send usage telemetry. They make network requests when you ask them to fetch a URL, download a model, sign in, or use another network feature.</p>
    <h2>Website and optional cookies</h2>
    <p>Sylphx Hosting and Cloudflare process request details such as your IP address to deliver and protect this site. Anymd stores your cookie choice in your browser.</p>
    <p>Optional analytics and advertising stay off until you opt in, wherever you are. Global Privacy Control turns off optional measurement wherever you are and overrides any saved choice.</p>
    <p>Choose <strong>Reject optional</strong> to turn off both, <strong>Analytics only</strong> to allow measurement without ad tracking, or <strong>Allow analytics &amp; ads</strong> to also allow ad measurement. Anymd configures the Google tag not to use site activity for ad personalization. Use <strong>Cookie settings</strong> in the footer to change your choice. Turning measurement off does not delete data already sent.</p>
    <p>When analytics is on, Google Analytics 4 measures visits and the start of hosted checkout, including the selected currency, amount, plan and which Anymd link led to pricing. If you explicitly allow analytics, we also measure actions such as conversions, copying, downloads, quote searches, Pro link clicks and CLI authorization. These events use counts, file formats and predefined labels, not file names, document contents or search terms. The page you return to after checkout does not measure the purchase. Google may process your IP address, browser and device details, cookie identifiers, and, if ads are enabled, advertising attribution signals. Anymd does not include your account details, documents, card details, or payment or sign-in links in analytics events. Read <a href="https://policies.google.com/technologies/partner-sites">how Google uses data from sites that use its services</a>.</p>
    <p>When checkout starts, Anymd attempts to send Sylphx Events the checkout session ID and your measurement permissions. If analytics is on, we also include any available Google Analytics client and session IDs and the pricing page address with supported campaign labels. If ads are on, we also include available ad click and ad cookie IDs. If both are off, including under Global Privacy Control, the checkout record contains no tracking fields. After Money confirms payment, Sylphx Events can report an opaque transaction ID, currency and amount to Google Analytics when purchase measurement is enabled and permitted by your settings. You don’t have to return to Anymd for that report.</p>
    <p>Where opt-in is required we rely on your consent. Elsewhere we use measurement to understand and improve the site and see whether ads work, subject to your choice and applicable law. Optional tracking has no effect on Studio, sign-in or buying Pro.</p>
    <h2>Accounts, Pro and support</h2>
    <p>Sylphx Auth processes your sign-in details to manage your account and session. If you choose Google sign-in, Google helps authenticate you. Sylphx Money and <a href="https://stripe.com/privacy">Stripe</a> process purchases. We use billing and contact details to deliver your licence, manage your account, handle refunds and meet legal obligations. We keep purchase records for six years for tax purposes. If you contact us, we use your message and address to reply and keep them for up to two years after the conversation ends.</p>
    <h2>Your rights</h2>
    <p>You can request access, correction or deletion, or object to processing by emailing <a href="mailto:legal@sylphx.com">legal@sylphx.com</a>. You can complain to the <a href="https://ico.org.uk/">UK Information Commissioner’s Office</a> or your local data protection authority. See the <a href="https://sylphx.com/legal/privacy">Sylphx Privacy Policy</a> for other Sylphx services.</p>
  </article></section>;
}
