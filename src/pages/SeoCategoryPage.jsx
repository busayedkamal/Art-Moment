import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Image as ImageIcon, Printer, RefreshCw, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';
import PublicHeader from '../components/PublicHeader';
import SeoHead from '../components/SeoHead';
import { useLanguage } from '../contexts/LanguageContext';
import { supabase } from '../lib/supabase';
import { isProductAvailable, normalizeStockQuantity } from '../utils/productStock';

const SITE_URL = 'https://art-moment.com';

const SEO_CATEGORY_PAGES = {
  photoPrinting: {
    path: '/photo-printing',
    category: ['printing', 'طباعة'],
    ar: {
      eyebrow: 'خدمة طباعة الصور',
      title: 'طباعة الصور بجودة تحفظ لحظاتك',
      description: 'اطبع صور الجوال والكاميرا بمقاسات عملية وأسعار واضحة قبل تجهيز الطلب.',
      intro: 'ابدأ باختيار المقاس، ارفع صورك، ثم راجع العدد والسعر قبل إضافة طلب الطباعة إلى السلة.',
    },
    en: {
      eyebrow: 'Photo printing service',
      title: 'Photo printing made for lasting memories',
      description: 'Print phone and camera photos in practical sizes with clear pricing before checkout.',
      intro: 'Choose a size, upload your photos, then review quantity and price before adding the print order to your cart.',
    },
  },
  photographicPrinting: {
    path: '/photographic-printing',
    category: ['printing', 'طباعة'],
    ar: {
      eyebrow: 'ورق صور مختار بعناية',
      title: 'طباعة الصور الفوتوغرافية',
      description: 'طباعة فوتوغرافية للألبومات والإطارات والذكريات اليومية، بمقاسات وأسعار واضحة قبل إتمام الطلب.',
      intro: 'اختر المقاس وارفع صورك وحدد الكمية، ثم راجع طلبك قبل إضافته إلى السلة. تحفظ الملفات الأصلية في مساحة تخزين خاصة ومحدودة الوصول.',
    },
    en: {
      eyebrow: 'Carefully selected photo paper',
      title: 'Photographic photo printing',
      description: 'Photographic prints for albums, frames, and everyday memories, with sizes and prices shown before checkout.',
      intro: 'Choose a size, upload your photos, set the quantity, and review the order before adding it to your cart. Originals stay in private, access-controlled storage.',
    },
  },
  printSizes: {
    path: '/photo-print-sizes',
    category: ['printing', 'طباعة'],
    ar: {
      eyebrow: 'اختر المقاس الأنسب',
      title: 'مقاسات طباعة الصور',
      description: 'دليل مبسط لاختيار مقاس طباعة الصور المناسب للألبوم أو الإطار، مع السعر قبل إتمام الطلب.',
      intro: 'استخدم أداة الطباعة لاختيار المقاس ومشاهدة السعر الفعلي لكل نسخة قبل رفع الطلب.',
    },
    en: {
      eyebrow: 'Choose the right size',
      title: 'Photo print sizes',
      description: 'A simple guide to choosing print sizes for albums and frames, with pricing shown before checkout.',
      intro: 'Use the print builder to choose a size and see the per-copy price before submitting your order.',
    },
  },
  albums: {
    path: '/store/albums',
    category: ['albums', 'ألبومات'],
    ar: {
      eyebrow: 'حفظ الصور المطبوعة',
      title: 'ألبومات الصور',
      description: 'تصفح ألبومات الصور المتوفرة بمقاسات وألوان مختلفة، مع تفاصيل السعة والخامة والتوفر.',
      intro: 'قارن السعة والمقاس واللون، ثم افتح صفحة المنتج لمراجعة جميع التفاصيل والخيارات.',
    },
    en: {
      eyebrow: 'Preserve your prints',
      title: 'Photo albums',
      description: 'Browse photo albums in different sizes and colors with capacity, material, and availability details.',
      intro: 'Compare capacity, size, and color, then open a product page for all details and options.',
    },
  },
  frames: {
    path: '/store/frames',
    category: ['frames', 'إطارات'],
    ar: {
      eyebrow: 'اعرض لحظاتك',
      title: 'إطارات الصور',
      description: 'إطارات للصور المطبوعة بمقاسات وخامات متنوعة، مع توضيح المقاس والتوفر لكل منتج.',
      intro: 'اختر الإطار المناسب لمساحتك، وتحقق من المقاس والخامة قبل إضافته إلى السلة.',
    },
    en: {
      eyebrow: 'Display your moments',
      title: 'Photo frames',
      description: 'Frames for printed photos in varied sizes and materials, with clear size and availability details.',
      intro: 'Choose a frame for your space and review its size and material before adding it to the cart.',
    },
  },
  supplies: {
    path: '/store/photo-supplies',
    category: ['stickers', 'ملصقات', 'supplies', 'مستلزمات'],
    ar: {
      eyebrow: 'تفاصيل تكمل الذكرى',
      title: 'مستلزمات حفظ الصور',
      description: 'ملصقات ومستلزمات مختارة لتنظيم الصور وتزيين الألبومات وحفظ الذكريات.',
      intro: 'تصفح المنتجات المكملة للطباعة والألبومات، وافتح صفحة كل منتج لمعرفة محتوى العبوة وخياراته.',
    },
    en: {
      eyebrow: 'Details that complete the memory',
      title: 'Photo preservation supplies',
      description: 'Selected stickers and supplies for organizing prints, decorating albums, and preserving memories.',
      intro: 'Browse products that complement prints and albums, with package contents and options on every product page.',
    },
  },
};

function matchesCategory(product, categories) {
  return categories.some((category) => String(product.category || '').toLowerCase() === String(category).toLowerCase());
}

export default function SeoCategoryPage({ pageKey }) {
  const config = SEO_CATEGORY_PAGES[pageKey] || SEO_CATEGORY_PAGES.photoPrinting;
  const { language, direction } = useLanguage();
  const text = config[language] || config.ar;
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [cartCount, setCartCount] = useState(0);

  useEffect(() => {
    try {
      const cart = JSON.parse(localStorage.getItem('art_moment_cart') || '[]');
      setCartCount(cart.reduce((sum, item) => sum + Number(item.qty || 0), 0));
    } catch {
      setCartCount(0);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const loadProducts = async () => {
      setLoading(true);
      setLoadError('');
      const { data, error } = await supabase.from('products').select('*').order('sort_order', { ascending: true });
      if (!active) return;
      if (error) {
        console.error('Unable to load category products:', error);
        setProducts([]);
        setLoadError(language === 'en' ? 'Products could not be loaded right now.' : 'تعذر تحميل منتجات هذا القسم حالياً.');
      } else {
        setProducts((data || []).filter((product) => matchesCategory(product, config.category)));
      }
      setLoading(false);
    };
    loadProducts();
    return () => { active = false; };
  }, [config.category, language]);

  const structuredData = useMemo(() => {
    const pageUrl = `${SITE_URL}${config.path}`;
    return [
      {
        '@type': 'CollectionPage',
        '@id': `${pageUrl}#collection`,
        url: pageUrl,
        name: text.title,
        description: text.description,
        inLanguage: language === 'en' ? 'en' : 'ar',
        isPartOf: { '@id': `${SITE_URL}/#website` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: language === 'en' ? 'Home' : 'الرئيسية', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: text.title, item: pageUrl },
        ],
      },
    ];
  }, [config.path, language, text.description, text.title]);

  const Arrow = direction === 'rtl' ? ArrowLeft : ArrowRight;

  return (
    <div className="art-page min-h-screen pb-16 font-[Tajawal]" dir={direction}>
      <SeoHead
        title={`${text.title} | لحظة فن Art Moment`}
        description={text.description}
        path={config.path}
        structuredData={structuredData}
      />
      <PublicHeader cartCount={cartCount} />

      <main>
        <section className="art-shell border-b border-[#262626]/10 py-10 sm:py-16">
          <nav className="mb-7 flex items-center gap-2 text-xs font-bold text-[#666666]" aria-label={language === 'en' ? 'Breadcrumb' : 'مسار التنقل'}>
            <Link to="/" className="hover:text-[#B96F7D]">{language === 'en' ? 'Home' : 'الرئيسية'}</Link>
            <span>/</span>
            <span className="text-[#262626]">{text.title}</span>
          </nav>
          <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div className="max-w-3xl">
              <p className="mb-3 text-xs font-black text-[#C6A56B]">{text.eyebrow}</p>
              <h1 className="art-page-title">{text.title}</h1>
              <p className="art-body mt-5 max-w-2xl font-medium">{text.description}</p>
              <p className="art-body mt-3 max-w-2xl text-[#666666]">{text.intro}</p>
            </div>
            <Link to="/print" className="inline-flex min-h-12 items-center justify-center gap-2 bg-[#262626] px-6 text-sm font-black text-white">
              <Printer size={19} /> {language === 'en' ? 'Print your photos now' : 'اطبع صورك الآن'}
            </Link>
          </div>
        </section>

        <section className="art-shell py-10 sm:py-14">
          <div className="mb-7 flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-black text-[#C6A56B]">{language === 'en' ? 'Available now' : 'المتوفر الآن'}</p>
              <h2 className="art-section-title mt-2">{language === 'en' ? 'Choose your product' : 'اختر منتجك'}</h2>
            </div>
            <Link to="/store" className="flex items-center gap-2 text-sm font-black text-[#666666] hover:text-[#B96F7D]">
              {language === 'en' ? 'Full store' : 'كل المتجر'} <Arrow size={17} />
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
              {[0, 1, 2, 3].map((item) => <div key={item} className="aspect-[4/5] animate-pulse bg-[#262626]/5" />)}
            </div>
          ) : loadError ? (
            <div className="border-y border-red-100 bg-red-50/40 py-14 text-center">
              <AlertCircle className="mx-auto text-red-400" size={32} />
              <p className="mt-4 text-sm font-bold text-[#666666]">{loadError}</p>
              <button type="button" onClick={() => window.location.reload()} className="mt-5 inline-flex min-h-11 items-center gap-2 bg-[#262626] px-5 text-sm font-black text-white">
                <RefreshCw size={16} /> {language === 'en' ? 'Try again' : 'إعادة المحاولة'}
              </button>
            </div>
          ) : products.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
              {products.map((product) => {
                const stock = normalizeStockQuantity(product.stock_quantity);
                const available = isProductAvailable({ ...product, stockQuantity: stock, inStock: product.in_stock });
                const productName = language === 'en' && product.name_en ? product.name_en : product.name;
                const description = language === 'en' && product.description_en ? product.description_en : product.description;
                return (
                  <article key={product.id} className="art-product-card flex min-w-0 flex-col overflow-hidden p-3 sm:p-4">
                    <Link to={`/store/products/${product.id}`} className="relative block aspect-square overflow-hidden bg-[#F3F0EC]">
                      {product.image ? (
                        <img
                          src={product.image}
                          alt={productName}
                          width="640"
                          height="640"
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                        />
                      ) : <ImageIcon className="h-full w-full p-16 text-[#666666]/25" />}
                      <span className={`absolute bottom-2 end-2 px-2 py-1 text-[10px] font-black ${available ? 'bg-white text-[#262626]' : 'bg-red-500 text-white'}`}>
                        {available
                          ? (stock === null ? (language === 'en' ? 'Available' : 'متوفر') : `${language === 'en' ? 'Available' : 'المتوفر'}: ${stock}`)
                          : (language === 'en' ? 'Out of stock' : 'غير متوفر')}
                      </span>
                    </Link>
                    <div className="flex flex-1 flex-col pt-4">
                      <h3 className="art-product-title">
                        <Link to={`/store/products/${product.id}`} className="hover:text-[#B96F7D]">{productName}</Link>
                      </h3>
                      <p className="mt-2 line-clamp-2 text-xs leading-6 text-[#666666]">{description}</p>
                      <div className="mt-auto flex items-end justify-between gap-2 border-t border-[#262626]/10 pt-4">
                        <strong className="text-lg font-black text-[#B96F7D]">{Number(product.price || 0).toFixed(2)} <small>{language === 'en' ? 'SAR' : 'ر.س'}</small></strong>
                        <Link to={`/store/products/${product.id}`} className="flex h-11 w-11 items-center justify-center bg-[#262626] text-white" aria-label={productName}>
                          <ShoppingBag size={18} />
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="border-y border-[#262626]/10 py-16 text-center">
              <p className="text-sm font-bold text-[#666666]">{language === 'en' ? 'No products are listed in this category yet.' : 'لا توجد منتجات مدرجة في هذا القسم حالياً.'}</p>
              <Link to="/store" className="mt-5 inline-flex min-h-11 items-center bg-[#262626] px-5 text-sm font-black text-white">
                {language === 'en' ? 'Browse the store' : 'تصفح المتجر'}
              </Link>
            </div>
          )}
        </section>

        <nav className="art-shell grid grid-cols-2 gap-2 border-t border-[#262626]/10 pt-8 text-sm sm:grid-cols-3 lg:grid-cols-6" aria-label={language === 'en' ? 'Related categories' : 'أقسام ذات صلة'}>
          {Object.values(SEO_CATEGORY_PAGES).map((page) => (
            <Link key={page.path} to={page.path} className="flex min-h-12 items-center border border-[#262626]/10 bg-white px-3 font-bold transition-colors hover:border-[#C6A56B]">
              {page[language]?.title || page.ar.title}
            </Link>
          ))}
        </nav>
      </main>
    </div>
  );
}
