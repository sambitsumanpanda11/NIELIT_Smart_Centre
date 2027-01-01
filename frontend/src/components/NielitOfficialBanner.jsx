import nielitLogo from '../assets/logo1.jpg';
import meityEmblem from '../assets/meity_emblem.png';

export default function NielitOfficialBanner({ compact = false }) {
  return (
    <header
      className={`auth-official-banner ${compact ? 'is-compact' : ''}`}
      aria-label="NIELIT Bhubaneswar Official Header"
    >
      <div className="auth-official-toprow">
        <div className="auth-ministry-lockup">
          <img
            src={meityEmblem}
            alt="Ministry of Electronics and Information Technology, Government of India"
            className="auth-meity-logo"
          />
        </div>

        <div className="auth-nielit-lockup">
          <img src={nielitLogo} alt="NIELIT - रा.इ.सू.प्रौ.सं." />
        </div>
      </div>

      <div className="auth-official-titles">
        <p className="auth-official-title-hi">
          राष्ट्रीय इलेक्ट्रॉनिकी एवं सूचना प्रौद्योगिकी संस्थान (रा.इ.सू.प्रौ.सं.), भुवनेश्वर
        </p>
        <p className="auth-official-sub-hi">
          (इलेक्ट्रॉनिकी एवं सूचना प्रौद्योगिकी मंत्रालय, भारत सरकार की एक स्वायत्त वैज्ञानिक संस्था)
        </p>
        <p className="auth-official-title-en">
          National Institute of Electronics &amp; Information Technology (NIELIT), Bhubaneswar
        </p>
        <p className="auth-official-sub-en">
          (An Autonomous Scientific Society of Ministry of Electronics &amp; Information Technology, Govt. of India)
        </p>
      </div>
    </header>
  );
}
