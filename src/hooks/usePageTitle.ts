import { useEffect } from 'react';

/** Sets the browser tab title while the page is open. */
export function usePageTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} | RentHub` : 'RentHub - House & Apartment Rentals in Addis Ababa';
  }, [title]);
}
