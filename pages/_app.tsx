import '@fontsource/dm-sans/latin-400.css'
import '@fontsource/dm-sans/latin-600.css'
import '@fontsource/baskervville/latin-400.css'
import '@fontsource/baskervville/latin-400-italic.css'
import '@fontsource/noto-sans-bengali/bengali-400.css'
import '@fontsource/noto-sans-bengali/bengali-600.css'
import type { AppProps } from 'next/app'
import '../styles/global.css'
import '../styles/desk.css'
import '../styles/rooms.css'
import '../styles/rates.css'
import '../styles/coast.css'
import '../styles/staff.css'
import '../styles/luxe.css'
export default function App({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />
}
