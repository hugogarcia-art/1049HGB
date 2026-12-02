'use client';

import { useEffect } from 'react';
import { Circle, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';

export type ReenAdsMapPoint = { latitude: number; longitude: number };

type Props = {
  point: ReenAdsMapPoint | null;
  radiusKm: number;
  onSelect: (point: ReenAdsMapPoint) => void;
};

function MapClickHandler({ onSelect }: { onSelect: Props['onSelect'] }) {
  useMapEvents({
    click(event) {
      onSelect({ latitude: event.latlng.lat, longitude: event.latlng.lng });
    },
  });
  return null;
}

function MapViewport({ point, radiusKm }: Pick<Props, 'point' | 'radiusKm'>) {
  const map = useMap();

  useEffect(() => {
    if (point) map.setView([point.latitude, point.longitude], Math.max(map.getZoom(), 8));
  }, [map, point]);

  return point ? (
    <Circle
      center={[point.latitude, point.longitude]}
      radius={radiusKm * 1000}
      pathOptions={{ color: '#3b82f6', fillColor: '#3b82f6', fillOpacity: 0.18 }}
    />
  ) : null;
}

export default function ReenAdsLocationMap({ point, radiusKm, onSelect }: Props) {
  return (
    <MapContainer
      center={point ? [point.latitude, point.longitude] : [-16.5, -64.5]}
      zoom={point ? 8 : 4}
      minZoom={2}
      maxZoom={18}
      scrollWheelZoom
      style={{ height: 300, width: '100%', borderRadius: 10, zIndex: 0 }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <MapClickHandler onSelect={onSelect} />
      <MapViewport point={point} radiusKm={radiusKm} />
    </MapContainer>
  );
}
