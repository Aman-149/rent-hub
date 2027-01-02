import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Bed,
  Bath,
  Maximize2,
  MapPin,
  Calendar,
  Heart,
  Share2,
  AlertTriangle,
  MessageSquare,
  Sparkles,
  Wifi,
  Car,
  Zap,
  Droplets,
  Shield,
  Layers,
  Phone,
  CheckCircle,
  Eye,
  ArrowLeft,
  Star,
  StarHalf,
  User as UserIcon
} from 'lucide-react';
import { usePageTitle } from '../hooks/usePageTitle';
import { formatAmount } from '../utils/format';
import { Property, Review } from '../types';
import { api, mediaUrl } from '../services/api';
import { useAuth } from '../store/authContext';
import { useToast } from '../components/common/Toast';
import { PropertyCard } from '../components/properties/PropertyCard';
import { PhotoViewer } from '../components/properties/PhotoViewer';
import { InquiryModal } from '../components/inquiries/InquiryModal';
import { ReportModal } from '../components/inquiries/ReportModal';

export const PropertyDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { showToast } = useToast();

  const [property, setProperty] = useState<Property | null>(null);
  usePageTitle(property?.title ?? 'Property');
  const [similarProperties, setSimilarProperties] = useState<Property[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  // Modals
  const [isInquiryOpen, setIsInquiryOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isPhotoViewerOpen, setIsPhotoViewerOpen] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);

  // Reviews
  const [reviews, setReviews] = useState<Review[]>([]);
  const [newRating, setNewRating] = useState<number>(5);
  const [newComment, setNewComment] = useState<string>('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  useEffect(() => {
    async function loadProperty() {
      if (!id) return;
      setIsLoading(true);
      try {
        const [res, reviewsRes] = await Promise.all([
          api.getProperty(id),
          api.getPropertyReviews(id).catch(() => ({ reviews: [] }))
        ]);
        setProperty(res.property);
        setIsFavorite(res.property.isFavorite || false);
        setSimilarProperties(res.similarProperties || []);
        setActiveImageIndex(0);
        setReviews(reviewsRes.reviews || []);
      } catch (err: any) {
        showToast(err.message || 'Failed to load property details', 'error');
      } finally {
        setIsLoading(false);
      }
    }
    loadProperty();
    window.scrollTo(0, 0);
  }, [id]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!property) return;
    if (!isAuthenticated) {
      showToast('Please log in to write a review', 'info');
      navigate('/login');
      return;
    }
    if (!newComment.trim()) {
      showToast('Please share your thoughts or rental experience in the review', 'error');
      return;
    }

    setIsSubmittingReview(true);
    try {
      const res = await api.createPropertyReview(property.id, {
        rating: newRating,
        comment: newComment.trim()
      });
      showToast('Review submitted successfully! Thank you for your feedback.', 'success');
      setReviews(prev => [res.review, ...prev]);
      setNewComment('');
      setNewRating(5);
      setProperty(prev => prev ? { ...prev, reviewEligibility: 'reviewed' } : prev);
    } catch (err: any) {
      showToast(err.message || 'Failed to submit review', 'error');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleFavoriteToggle = async () => {
    if (!property) return;
    if (!isAuthenticated) {
      showToast('Please log in to save favorites', 'info');
      navigate('/login');
      return;
    }

    try {
      const nextFav = !isFavorite;
      setIsFavorite(nextFav);
      const res = await api.toggleFavorite(property.id);
      setIsFavorite(res.isFavorite);
      showToast(res.isFavorite ? 'Property saved to favorites' : 'Removed from favorites', 'info');
    } catch (err: any) {
      setIsFavorite(!isFavorite);
      showToast(err.message || 'Failed to update favorite', 'error');
    }
  };

  const handleStartChat = async () => {
    if (!property) return;
    if (!isAuthenticated) {
      showToast('Please log in to chat with the landlord', 'info');
      navigate('/login');
      return;
    }

    if (user?.id === property.landlordId) {
      showToast('You cannot start a conversation with yourself.', 'info');
      return;
    }

    try {
      const res = await api.startConversation({
        landlordId: property.landlordId,
        propertyId: property.id,
        initialMessage: `Hi, I am inquiring about "${property.title}". Is it available?`
      });
      navigate(`/messages?conv=${res.conversation.id}`);
    } catch (err: any) {
      showToast(err.message || 'Failed to initiate conversation', 'error');
    }
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: property?.title,
        text: `Check out this rental property in ${property?.neighborhood}: ${property?.title}`,
        url: window.location.href
      }).catch(() => {});
    } else {
      navigator.clipboard.writeText(window.location.href);
      showToast('Listing link copied to clipboard!', 'success');
    }
  };

  const getAmenityIcon = (name: string) => {
    const lower = name.toLowerCase();
    if (lower.includes('wifi') || lower.includes('wi-fi') || lower.includes('internet')) return <Wifi className="w-4 h-4 text-emerald-600" />;
    if (lower.includes('park')) return <Car className="w-4 h-4 text-emerald-600" />;
    if (lower.includes('generator') || lower.includes('power') || lower.includes('electricity')) return <Zap className="w-4 h-4 text-amber-600" />;
    if (lower.includes('water') || lower.includes('tank')) return <Droplets className="w-4 h-4 text-sky-600" />;
    if (lower.includes('security')) return <Shield className="w-4 h-4 text-emerald-600" />;
    if (lower.includes('elevator')) return <Layers className="w-4 h-4 text-indigo-600" />;
    return <CheckCircle className="w-4 h-4 text-emerald-600" />;
  };

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center">
        <div className="w-12 h-12 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-zinc-500 text-sm">Loading property details...</p>
      </div>
    );
  }

  if (!property) {
    return (
      <div className="max-w-md mx-auto my-20 p-8 bg-white rounded-3xl border border-zinc-200 text-center shadow-sm">
        <AlertTriangle className="w-12 h-12 text-rose-500 mx-auto mb-4" />
        <h2 className="text-lg font-bold text-zinc-900">Property Not Found</h2>
        <p className="text-xs text-zinc-500 mt-2">This listing might have been removed or is no longer accessible.</p>
        <Link
          to="/properties"
          className="mt-6 inline-block px-5 py-2.5 bg-emerald-600 text-white text-xs font-semibold rounded-xl"
        >
          Return to Properties
        </Link>
      </div>
    );
  }

  const isOwner = user?.id === property.landlordId;
  const isRented = property.status === 'rented';
  const isTakenDown = property.status === 'pending_approval';
  const averageRating = reviews.length
    ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
    : null;

  return (
    <div className="bg-zinc-50/40 min-h-screen pb-16">
      {/* Top Breadcrumb & Action Bar */}
      <div className="border-b border-zinc-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between">
          <Link
            to="/properties"
            className="flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-zinc-900 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Browse
          </Link>

          <div className="flex items-center gap-2">
            <button
              onClick={handleShare}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-medium rounded-lg transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>

            <button
              onClick={handleFavoriteToggle}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                isFavorite
                  ? 'bg-rose-50 border-rose-200 text-rose-600'
                  : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
              <span>{isFavorite ? 'Saved' : 'Save'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {/* Title & Location Header */}
        <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 text-xs font-bold bg-zinc-900 text-white rounded-md">
                {property.propertyType}
              </span>
              {property.isFeatured && (
                <span className="flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold bg-emerald-100 text-emerald-800 rounded-md">
                  <Sparkles className="w-3 h-3" /> Featured
                </span>
              )}
              {isTakenDown && (
                <span className="px-3 py-1 text-xs font-bold rounded-full bg-amber-100 text-amber-900">
                  Taken down by an administrator. Hidden from renters.
                </span>
              )}
              {isRented && (
                <span className="px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider bg-rose-100 text-rose-800 rounded-md">
                  Currently Rented
                </span>
              )}
              <span className="flex items-center gap-1 text-xs text-zinc-500">
                <Eye className="w-3.5 h-3.5" /> {property.viewsCount} views
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-zinc-900 tracking-tight">
              {property.title}
            </h1>
            <div className="flex items-center gap-1.5 text-sm text-zinc-600 mt-1">
              <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{property.address || `${property.neighborhood}, ${property.city}`}</span>
            </div>
          </div>

          <div className="text-left md:text-right">
            <div className="text-3xl font-extrabold text-zinc-900">
              {formatAmount(property.price)}{' '}
              <span className="text-sm font-bold text-emerald-700">{property.currency || 'ETB'}</span>
              <span className="text-xs font-normal text-zinc-500"> / month</span>
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">
              Available from: {property.availableFrom ? new Date(property.availableFrom).toLocaleDateString() : 'Immediate'}
            </p>
          </div>
        </div>

        {/* Gallery Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-8">
          {/* Main Large Image */}
          <div className="lg:col-span-2 aspect-[16/10] rounded-3xl overflow-hidden bg-zinc-900 relative shadow-sm border border-zinc-200">
            <button
              id="btn-open-photos"
              type="button"
              disabled={property.images.length === 0}
              onClick={() => setIsPhotoViewerOpen(true)}
              aria-label="View photos full screen"
              className="block w-full h-full cursor-zoom-in disabled:cursor-default focus-visible:-outline-offset-4"
            >
              <img
                src={mediaUrl(property.images[activeImageIndex]?.imageUrl || 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=1200&auto=format&fit=crop&q=80')}
                alt={property.title}
                fetchPriority="high"
                className="w-full h-full object-cover"
              />
            </button>
            {property.images[activeImageIndex]?.caption && (
              <div className="absolute bottom-3 left-3 bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-xl text-white text-xs font-medium pointer-events-none">
                {property.images[activeImageIndex].caption}
              </div>
            )}
            {property.images.length > 0 && (
              <div className="absolute bottom-3 right-3 flex items-center gap-1.5 bg-black/70 px-3 py-1.5 rounded-xl text-white text-xs font-semibold pointer-events-none">
                <Maximize2 className="w-3.5 h-3.5" />
                {activeImageIndex + 1} / {property.images.length}
              </div>
            )}
          </div>

          {/* Thumbnails: a strip to swipe on phones, a column beside the photo on desktop */}
          {property.images.length > 1 && (
            <div className="flex lg:flex-col gap-3 p-1 overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto lg:max-h-[480px]">
              {property.images.map((img, idx) => (
                <button
                  key={img.id || idx}
                  type="button"
                  onClick={() => setActiveImageIndex(idx)}
                  aria-label={`Show photo ${idx + 1}`}
                  aria-pressed={activeImageIndex === idx}
                  className={`relative shrink-0 w-28 lg:w-full aspect-[16/10] rounded-2xl overflow-hidden border-2 transition-all ${
                    activeImageIndex === idx ? 'border-emerald-600 ring-2 ring-emerald-600/30' : 'border-transparent opacity-80 hover:opacity-100'
                  }`}
                >
                  <img src={mediaUrl(img.imageUrl)} alt="" loading="lazy" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Two Column Layout: Details & Action Card */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Column: Details, Specs, Amenities, Description */}
          <div className="lg:col-span-2 space-y-8">
            {/* Key Specs Card */}
            <div className="bg-white rounded-3xl p-6 border border-zinc-200 shadow-sm grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-3 bg-zinc-50 rounded-2xl border border-zinc-100 text-center">
                <Bed className="w-5 h-5 text-emerald-600 mx-auto mb-1" />
                <span className="text-xs text-zinc-500 block">Bedrooms</span>
                <span className="text-sm font-bold text-zinc-900">{property.bedrooms === 0 ? 'Studio' : `${property.bedrooms} ${property.bedrooms === 1 ? 'Bed' : 'Beds'}`}</span>
              </div>
              <div className="p-3 bg-zinc-50 rounded-2xl border border-zinc-100 text-center">
                <Bath className="w-5 h-5 text-emerald-600 mx-auto mb-1" />
                <span className="text-xs text-zinc-500 block">Bathrooms</span>
                <span className="text-sm font-bold text-zinc-900">{property.bathrooms} Bath</span>
              </div>
              <div className="p-3 bg-zinc-50 rounded-2xl border border-zinc-100 text-center">
                <Maximize2 className="w-5 h-5 text-emerald-600 mx-auto mb-1" />
                <span className="text-xs text-zinc-500 block">Size Area</span>
                <span className="text-sm font-bold text-zinc-900">{property.sizeSqFt ? `${property.sizeSqFt} m²` : 'Not stated'}</span>
              </div>
              <div className="p-3 bg-zinc-50 rounded-2xl border border-zinc-100 text-center">
                <Calendar className="w-5 h-5 text-emerald-600 mx-auto mb-1" />
                <span className="text-xs text-zinc-500 block">Furnished</span>
                <span className="text-sm font-bold text-zinc-900">{property.isFurnished ? 'Fully Furnished' : 'Unfurnished'}</span>
              </div>
            </div>

            {/* Property Description */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-zinc-200 shadow-sm space-y-4">
              <h3 className="text-lg font-bold text-zinc-900">About this Property</h3>
              <p className="text-sm text-zinc-700 leading-relaxed whitespace-pre-line">
                {property.description}
              </p>
            </div>

            {/* Amenities Grid */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-zinc-200 shadow-sm space-y-4">
              <h3 className="text-lg font-bold text-zinc-900">Amenities & Features</h3>
              {property.amenities?.length ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
                  {property.amenities.map(amenity => (
                    <div
                      key={amenity}
                      className="flex items-center gap-2.5 p-3 rounded-xl bg-zinc-50 border border-zinc-100 text-xs font-semibold text-zinc-800"
                    >
                      {getAmenityIcon(amenity)}
                      <span>{amenity}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-600">The landlord hasn't listed any amenities.</p>
              )}
            </div>

            {/* Location & Neighborhood Info */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-zinc-200 shadow-sm space-y-4">
              <h3 className="text-lg font-bold text-zinc-900">Location</h3>
              <div className="p-4 bg-emerald-50/60 rounded-2xl border border-emerald-100 space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                  <MapPin className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{property.neighborhood}, {property.city}</span>
                </div>
                {property.address && property.address !== `${property.neighborhood}, ${property.city}` && (
                  <p className="text-xs text-emerald-950/80 leading-relaxed">{property.address}</p>
                )}
              </div>
            </div>

            {/* Tenant Ratings & Reviews Section */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-zinc-200 shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-100 pb-4">
                <div>
                  <h3 className="text-lg font-bold text-zinc-900">Tenant Ratings & Reviews</h3>
                  <p className="text-xs text-zinc-500 mt-0.5">Renters can post after a scheduled viewing or an approved application.</p>
                </div>

                {averageRating === null ? (
                  <span className="text-xs font-semibold text-zinc-500">No reviews yet</span>
                ) : (
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1 text-amber-500">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`w-4 h-4 ${
                            averageRating >= star
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-zinc-200'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-sm font-extrabold text-zinc-900">
                      {averageRating.toFixed(1)}
                    </span>
                    <span className="text-xs text-zinc-500">
                      ({reviews.length} {reviews.length === 1 ? 'review' : 'reviews'})
                    </span>
                  </div>
                )}
              </div>

              {/* Reviews List */}
              <div className="space-y-4">
                {reviews.length === 0 ? (
                  <div className="text-center py-8 bg-zinc-50 rounded-2xl border border-zinc-100">
                    <Star className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
                    <p className="text-xs font-semibold text-zinc-600">No reviews yet for this listing</p>
                  </div>
                ) : (
                  reviews.map((rev) => (
                    <div key={rev.id} className="p-4 bg-zinc-50/80 rounded-2xl border border-zinc-100 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-zinc-100 ring-1 ring-zinc-200 flex items-center justify-center flex-shrink-0">
                            <UserIcon className="w-4 h-4 text-zinc-500" />
                          </div>
                          <div>
                            <h5 className="text-xs font-bold text-zinc-900">{rev.renter?.name || 'Former user'}</h5>
                            <span className="text-xs text-zinc-500">
                              {new Date(rev.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 text-amber-400">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-3 h-3 ${rev.rating >= s ? 'fill-amber-400' : 'text-zinc-200'}`}
                            />
                          ))}
                        </div>
                      </div>

                      <p className="text-xs text-zinc-700 leading-relaxed pl-10">
                        {rev.comment}
                      </p>
                    </div>
                  ))
                )}
              </div>

              {/* Submit Review Form */}
              <div className="pt-4 border-t border-zinc-100">
                <h4 className="text-sm font-bold text-zinc-900 mb-3">Leave a Review</h4>
                {!isAuthenticated ? (
                  <div className="p-4 bg-zinc-50 rounded-2xl border border-zinc-100 flex items-center justify-between">
                    <span className="text-xs text-zinc-600">Please sign in to write a review.</span>
                    <Link
                      to="/login"
                      className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-bold rounded-xl hover:bg-emerald-700"
                    >
                      Sign In
                    </Link>
                  </div>
                ) : property.reviewEligibility !== 'eligible' ? (
                  <p className="p-4 bg-zinc-50 rounded-2xl border border-zinc-100 text-xs text-zinc-600">
                    {property.reviewEligibility === 'owner'
                      ? "You can't review your own listing."
                      : property.reviewEligibility === 'reviewed'
                        ? "You've already reviewed this listing."
                        : 'You can review this listing after the landlord schedules your viewing or approves your application.'}
                  </p>
                ) : (
                  <form onSubmit={handleSubmitReview} className="space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-zinc-600">Your Rating:</span>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setNewRating(star)}
                            aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
                            aria-pressed={newRating === star}
                            className="p-1 hover:scale-110 transition-transform"
                          >
                            <Star
                              className={`w-5 h-5 ${
                                newRating >= star ? 'fill-amber-400 text-amber-400' : 'text-zinc-300'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </div>

                    <textarea
                      rows={3}
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      aria-label="Your review"
                      placeholder="Write your honest review about this property, landlord communication, building amenities..."
                      className="w-full px-3.5 py-2.5 bg-zinc-50 border border-zinc-200 rounded-2xl text-xs focus:ring-2 focus:ring-emerald-600 outline-none resize-none"
                      required
                    />

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isSubmittingReview}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition shadow-sm disabled:opacity-50"
                      >
                        {isSubmittingReview ? 'Submitting...' : 'Post Review'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Sticky Landlord & Inquiries Action Box */}
          <div className="space-y-6">
            <div className="bg-white rounded-3xl p-6 border border-zinc-200 shadow-md sticky top-24 space-y-6">
              {/* Rent summary */}
              <div>
                <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Monthly Rent</span>
                <div className="text-2xl font-black text-zinc-900 mt-0.5">
                  {formatAmount(property.price)} {property.currency || 'ETB'}
                </div>
                <span className="text-xs text-zinc-500">Contact preference: {property.contactPreference || 'Platform Chat'}</span>
              </div>

              {/* Landlord Card */}
              {property.landlord && (
                <div className="p-4 bg-zinc-50 rounded-2xl border border-zinc-100 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-zinc-200 ring-2 ring-white shadow-sm flex items-center justify-center flex-shrink-0">
                      <UserIcon className="w-6 h-6 text-zinc-500" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-sm font-bold text-zinc-900 truncate">{property.landlord.name}</h4>
                      </div>
                      <span className="text-xs text-zinc-500 block">Property Owner</span>
                    </div>
                  </div>

                  {property.landlord.bio && (
                    <p className="text-xs text-zinc-600 line-clamp-2 leading-snug">
                      "{property.landlord.bio}"
                    </p>
                  )}
                </div>
              )}

              {/* Action Buttons */}
              <div className="space-y-2.5">
                {isOwner ? (
                  <Link
                    to={`/properties/${property.id}/edit`}
                    className="w-full py-3 px-4 bg-zinc-900 hover:bg-zinc-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-sm transition-colors"
                  >
                    Edit This Listing
                  </Link>
                ) : (
                  <>
                    <button
                      id="btn-open-inquiry"
                      disabled={isRented || isTakenDown}
                      onClick={() => {
                        if (!isAuthenticated) {
                          showToast('Please log in to send inquiries', 'info');
                          navigate('/login');
                        } else {
                          setIsInquiryOpen(true);
                        }
                      }}
                      className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-50"
                    >
                      <Calendar className="w-4 h-4" />
                      <span>{isTakenDown ? 'Taken Down' : isRented ? 'Currently Rented' : 'Send Inquiry / Schedule Tour'}</span>
                    </button>

                    <button
                      id="btn-direct-chat"
                      onClick={handleStartChat}
                      className="w-full py-3 px-4 bg-zinc-900 hover:bg-zinc-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-sm transition-colors"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>Message Landlord Directly</span>
                    </button>
                  </>
                )}
              </div>

              {/* Safety & Report links */}
              <div className="pt-4 border-t border-zinc-100 flex items-center justify-end text-xs text-zinc-500">
                <button
                  onClick={() => setIsReportOpen(true)}
                  className="text-zinc-500 hover:text-rose-600 font-medium transition-colors flex items-center gap-1"
                >
                  <AlertTriangle className="w-3 h-3" />
                  Report Listing
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Similar Properties */}
        {similarProperties.length > 0 && (
          <div className="mt-16 pt-12 border-t border-zinc-200">
            <h3 className="text-xl font-bold text-zinc-900 mb-6">
              Similar Properties in {property.neighborhood}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {similarProperties.map(sim => (
                <PropertyCard key={sim.id} property={sim} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Inquiry Modal */}
      <InquiryModal
        property={property}
        isOpen={isInquiryOpen}
        onClose={() => setIsInquiryOpen(false)}
      />

      {/* Report Modal */}
      {isPhotoViewerOpen && (
        <PhotoViewer
          images={property.images}
          index={activeImageIndex}
          title={property.title}
          onChange={setActiveImageIndex}
          onClose={() => setIsPhotoViewerOpen(false)}
        />
      )}
      <ReportModal
        property={property}
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
      />
    </div>
  );
};
