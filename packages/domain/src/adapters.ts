/**
 * Why: AGENTS.md and Spec 0001 require every external provider (maps, routing, geocoding,
 * object storage, push notifications, and location) to stay behind an adapter interface.
 * Defining these minimal ports up front prevents vendor SDKs from leaking into domain code.
 */

export interface Coordinates {
  readonly lat: number;
  readonly lng: number;
}

export interface LocationSampleInput extends Coordinates {
  readonly accuracyMeters: number;
  readonly capturedAtDeviceIso: string;
  /** Why: Simulated tracks must always be explicitly flagged and never presented as live GPS. */
  readonly isSimulated: boolean;
}

export interface LocationProviderAdapter {
  readonly providerName: string;
  start(): Promise<void>;
  stop(): Promise<void>;
}

export interface RouteEstimate {
  readonly distanceMeters: number;
  readonly durationSeconds: number;
  /** Why: The UI labels whether an ETA came from a routing provider or a simple baseline. */
  readonly source: 'provider' | 'baseline';
}

export interface RoutingAdapter {
  readonly providerName: string;
  estimateRoute(origin: Coordinates, destination: Coordinates): Promise<RouteEstimate>;
}

export interface GeocodeResult extends Coordinates {
  readonly formattedAddress: string;
}

export interface GeocodingAdapter {
  readonly providerName: string;
  geocode(query: string): Promise<GeocodeResult | null>;
}

export interface MapProviderAdapter {
  readonly providerName: string;
}

export interface PresignedUrlResult {
  readonly url: string;
  readonly expiresAtIso: string;
}

export interface StorageAdapter {
  readonly providerName: string;
  createPresignedUploadUrl(objectKey: string, contentType: string): Promise<PresignedUrlResult>;
  createPresignedDownloadUrl(objectKey: string): Promise<PresignedUrlResult>;
}

export interface NotificationAdapter {
  readonly providerName: string;
  sendToUser(
    userId: string,
    title: string,
    body: string,
    data?: Record<string, string>,
  ): Promise<void>;
}
