import Document, {
  Html,
  Head,
  Main,
  NextScript,
  type DocumentContext,
} from 'next/document'
import { randomBytes } from 'node:crypto'
export default class HotelDocument extends Document<{
  nonce: string
  lang: string
}> {
  static async getInitialProps(ctx: DocumentContext) {
    const nonce = randomBytes(20).toString('base64')
    const dev = process.env.NODE_ENV === 'development'
    const hosted = process.env.HOTEL_MODE === 'hosted' || Boolean(process.env.VERCEL || process.env.DATABASE_URL)
    // Next's framework scripts use the request nonce. Guest HTML cannot add executable scripts.
    // Ad networks are allowed only when the hotel set a tracking ID and only on guest pages.
    const ads = (ctx.res as unknown as { hotelTracking?: boolean } | undefined)?.hotelTracking
    const adScripts = ads ? ' https://www.googletagmanager.com https://connect.facebook.net' : ''
    const adImages = ads ? ' https://www.facebook.com https://*.google-analytics.com https://www.googletagmanager.com https://googleads.g.doubleclick.net https://www.google.com https://www.google.com.bd' : ''
    const adConnect = ads ? ' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://www.facebook.com https://connect.facebook.net https://googleads.g.doubleclick.net https://www.google.com' : ''
    const adFrames = ads ? "; frame-src https://td.doubleclick.net https://www.googletagmanager.com" : ''
    ctx.res?.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; script-src 'self' 'nonce-${nonce}'${adScripts} ${dev ? "'unsafe-eval'" : ''}; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:${adImages}; font-src 'self'; connect-src 'self'${adConnect} ${dev ? 'ws://localhost:* ws://127.0.0.1:*' : ''}${adFrames}; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; manifest-src 'self'; worker-src 'self'${hosted ? '; upgrade-insecure-requests' : ''}`
    )
    if (hosted)
      ctx.res?.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains')
    return {
      ...(await Document.getInitialProps(ctx)),
      nonce,
      lang: /hotel_lang=bn/.test(ctx.req?.headers.cookie || '') ? 'bn' : 'en',
    }
  }
  render() {
    return (
      <Html lang={this.props.lang}>
        <Head nonce={this.props.nonce} />
        <body>
          <Main />
          <NextScript nonce={this.props.nonce} />
        </body>
      </Html>
    )
  }
}
