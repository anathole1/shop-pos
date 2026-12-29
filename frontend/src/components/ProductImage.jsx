import Logo from './Logo.jsx';

// The product's photo, or a drawn sneaker when no photo has been added yet.
export default function ProductImage({ image, src, size = 44 }) {
  const url = src || (image ? `/uploads/products/${image}` : null);
  return (
    <span className="thumb" style={{ width: size * 1.3, height: size }}>
      {url ? <img src={url} alt="" loading="lazy" /> : <Logo size={size * 0.7} />}
    </span>
  );
}
