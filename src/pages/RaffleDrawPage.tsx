import { useSearchParams, Link } from 'react-router-dom';
import { ArrowLeft, Gift } from 'lucide-react';
import SEO from '../components/SEO';
import RaffleDrum from '../components/RaffleDrum';
import { CAMPAIGN_CONFIG } from '../config/campaignConfig';
import { useTheme } from '../lib/ThemeContext';
import logo from '../assets/logo.svg';
import logoDark from '../assets/logoDark.svg';

export default function RaffleDrawPage() {
  const [searchParams] = useSearchParams();
  const { theme } = useTheme();

  const urlCid = searchParams.get('campaignId') || searchParams.get('campaign_id');
  const campaignId = urlCid ? Number(urlCid) : CAMPAIGN_CONFIG.campaignId;
  const authToken = searchParams.get('token') || searchParams.get('auth_token');
  const isLiveMode = searchParams.get('live') === '1';
  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const isEmbed = searchParams.get('embed') === '1' || isInIframe;

  return (
    <>
      <SEO
        title="Живо теглене на томболата | Ен Такси 6106"
        description="Официално теглене на победител в томболата на Ен Такси 6106 чрез дигитален барабан."
        canonicalUrl="https://6106.bg/tombola/draw"
      />
      <main className="min-h-screen py-8 md:py-12 bg-[#FED500] dark:bg-slate-950 flex items-center justify-center">
        <div className="max-w-3xl w-full mx-auto px-4 sm:px-6">
          {!isEmbed && (
            <div className="mb-6">
              <Link
                to="/tombola"
                className="inline-flex items-center gap-2 text-sm font-bold text-[#2A3182] dark:text-[#FED500] hover:underline"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Назад към страницата за томболата</span>
              </Link>
            </div>
          )}

          {/* Branded 6106.bg Header inside the iframe */}
          <div className="text-center mb-8">
            <img
              src={theme === 'dark' ? logoDark : logo}
              alt="Ен Такси 6106"
              width="140"
              height="44"
              className="h-10 w-auto mx-auto mb-4"
            />
            <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-accent text-white text-xs font-extrabold uppercase tracking-wider shadow-sm">
              <Gift className="w-3.5 h-3.5" />
              {CAMPAIGN_CONFIG.bannerBadge} • Кампания #{campaignId}
            </span>
            <h1 className="text-3xl sm:text-4xl font-black text-[#2A3182] dark:text-[#FED500] mt-3">
              {CAMPAIGN_CONFIG.prizeName}
            </h1>
          </div>

          <RaffleDrum campaignId={campaignId} authToken={authToken} demoMode={!isLiveMode} />
        </div>
      </main>
    </>
  );
}
