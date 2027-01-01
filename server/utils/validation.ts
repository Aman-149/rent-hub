import type { Property } from '../db/database';

/** A problem with what the client sent. The message is shown to the user. */
export class ValidationError extends Error {}

export const PROPERTY_TYPES: Property['propertyType'][] = ['Apartment', 'House', 'Villa', 'Studio', 'Condominium', 'Room'];
export const PROPERTY_STATUSES: Property['status'][] = ['active', 'rented', 'pending_approval', 'archived'];

const MAX_PRICE = 9_999_999_999; // properties.price is NUMERIC(12, 2)

export function isValidEmail(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length <= 180 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function text(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim()) throw new ValidationError(`${label} is required.`);
  if (value.trim().length > max) throw new ValidationError(`${label} must be ${max} characters or fewer.`);
  return value.trim();
}

function numberBetween(value: unknown, label: string, min: number, max: number): number {
  const n = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new ValidationError(`${label} must be a number between ${min} and ${max}.`);
  }
  return n;
}

function oneOf<T extends string>(value: unknown, label: string, allowed: T[]): T {
  if (!allowed.includes(value as T)) throw new ValidationError(`${label} must be one of: ${allowed.join(', ')}.`);
  return value as T;
}

function parseImages(value: unknown, propertyId: string): Property['images'] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ValidationError('Please add at least one photo of the property.');
  }
  return value.map((img, idx) => {
    const url = typeof img === 'string' ? img : img?.imageUrl;
    if (typeof url !== 'string' || !/^(https?:\/\/|\/uploads\/)\S+$/.test(url)) {
      throw new ValidationError('Each photo must be an uploaded image or a link starting with http:// or https://.');
    }
    return {
      id: `img_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 7)}`,
      propertyId,
      imageUrl: url,
      isPrimary: idx === 0,
      caption: typeof img?.caption === 'string' ? img.caption : '',
      sortOrder: idx + 1
    };
  });
}

/** Checks the listing fields present in `body`. Absent fields are left out of the result. */
export function parsePropertyFields(body: any, propertyId: string): Partial<Property> {
  const out: Partial<Property> = {};
  const has = (key: string) => body?.[key] !== undefined;

  if (has('title')) out.title = text(body.title, 'Title', 200);
  if (has('description')) out.description = text(body.description, 'Description', 10_000);
  if (has('propertyType')) out.propertyType = oneOf(body.propertyType, 'Property type', PROPERTY_TYPES);
  if (has('price')) out.price = numberBetween(body.price, 'Price', 1, MAX_PRICE);
  if (has('currency')) out.currency = text(body.currency, 'Currency', 10);
  if (has('city')) out.city = text(body.city, 'City', 100);
  if (has('neighborhood')) out.neighborhood = text(body.neighborhood, 'Neighborhood', 100);
  if (has('address')) out.address = text(body.address, 'Address', 300);
  if (has('bedrooms')) out.bedrooms = numberBetween(body.bedrooms, 'Bedrooms', 0, 50);
  if (has('bathrooms')) out.bathrooms = numberBetween(body.bathrooms, 'Bathrooms', 0, 50);
  if (has('sizeSqFt')) out.sizeSqFt = numberBetween(body.sizeSqFt, 'Size', 1, 1_000_000);
  if (has('isFurnished')) out.isFurnished = Boolean(body.isFurnished);
  if (has('availableFrom')) {
    out.availableFrom = text(body.availableFrom, 'Available date', 40);
    if (isNaN(Date.parse(out.availableFrom))) throw new ValidationError('Available date is not a valid date.');
  }
  if (has('contactPreference')) out.contactPreference = text(body.contactPreference, 'Contact preference', 100);
  if (has('status')) out.status = oneOf(body.status, 'Status', PROPERTY_STATUSES);
  if (has('amenities')) {
    if (!Array.isArray(body.amenities) || body.amenities.some((a: unknown) => typeof a !== 'string')) {
      throw new ValidationError('Amenities must be a list of names.');
    }
    out.amenities = body.amenities;
  }
  if (has('images')) out.images = parseImages(body.images, propertyId);
  return out;
}
