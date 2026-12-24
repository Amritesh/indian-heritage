import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { ImageWithFallback } from './ImageWithFallback';

type HeroBannerProps = { imageUrl?: string; imageLabel?: string };

export function HeroBanner({ imageUrl, imageLabel }: HeroBannerProps) {
  const [term, setTerm] = useState('');
  const navigate = useNavigate();
  return (
    <section className="archive-hero" aria-labelledby="archive-heading">
      <div className="archive-hero-copy">
        <span className="eyebrow">The Anand family collection · Digital archive</span>
        <h1 id="archive-heading">Small objects.<br /><em>Remarkable histories.</em></h1>
        <p>Explore India through its coins, stamps and paper money. Discover the details, follow the sources, and find a place in history.</p>
        <form role="search" className="archive-search" onSubmit={(event) => { event.preventDefault(); const query = term.trim(); navigate(query ? `/search?q=${encodeURIComponent(query)}` : '/search'); }}>
          <Search size={20} aria-hidden="true" />
          <input type="search" aria-label="Search the collection" placeholder="A ruler, denomination, theme or year…" value={term} onChange={(event) => setTerm(event.target.value)} />
          <button type="submit" aria-label="Search archive"><ArrowRight size={22} aria-hidden="true" /></button>
        </form>
        <div className="archive-hero-links">
          <Link to="/collections">Explore the collections <ArrowRight size={16} aria-hidden="true" /></Link>
          <Link to="/domains/stamps">Browse stamp albums <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </div>
      <div className="archive-hero-display">
        {imageUrl ? <><ImageWithFallback src={imageUrl} alt={imageLabel || 'From the archive'} className="archive-hero-image" /><div className="archive-object-caption"><span>From the collection</span><strong>{imageLabel || 'Explore the archive'}</strong></div></> : <div className="archive-hero-letterpress" aria-hidden="true"><span>भारत</span><span>INDIA</span><small>COINS · STAMPS · PAPER MONEY</small></div>}
      </div>
    </section>
  );
}
