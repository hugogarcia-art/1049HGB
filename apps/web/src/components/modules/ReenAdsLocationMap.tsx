'use client';

import { Fragment, useEffect } from 'react';
import { Circle, CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';

export type ReenAdsMapPoint = { latitude: number; longitude: number };
export type ReenAdsMapLocation = ReenAdsMapPoint & { id: string; radiusKm: number };

type Props = {
  locations: ReenAdsMapLocation[];
  pendingPoint: ReenAdsMapPoint | null;
  pendingRadiusKm: number;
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

function MapViewport({ point }: { point: ReenAdsMapPoint | null }) {
  const map = useMap();

  useEffect(() => {
    if (point) map.setView([point.latitude, point.longitude], Math.max(map.getZoom(), 8));
  }, [map, point?.latitude, point?.longitude]);

  return null;
}

export default function ReenAdsLocationMap({ locations, pendingPoint, pendingRadiusKm, onSelect }: Props) {
  const lastLocation = locations[locations.length - 1];
  const viewportPoint = pendingPoint ?? lastLocation ?? null;

  return (
    <MapContainer
      center={viewportPoint ? [viewportPoint.latitude, viewportPoint.longitude] : [-16.5, -64.5]}
      zoom={viewportPoint ? 8 : 4}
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
      {locations.map((location) => (
        <Fragment key={location.id}>
          <Circle
            center={[location.latitude, location.longitude]}
            radius={location.radiusKm * 1000}
            pathOptions={{ color: '#3b82f6', fillColor: '#3b82f6', fillOpacity: 0.18 }}
          />
          <CircleMarker center={[location.latitude, location.longitude]} radius={5} pathOptions={{ color: '#2563eb', fillColor: '#2563eb', fillOpacity: 1 }} />
        </Fragment>
      ))}
      {pendingPoint ? (
        <>
          <Circle
            center={[pendingPoint.latitude, pendingPoint.longitude]}
            radius={pendingRadiusKm * 1000}
            pathOptions={{ color: '#f59e0b', fillColor: '#f59e0b', fillOpacity: 0.16 }}
          />
          <CircleMarker center={[pendingPoint.latitude, pendingPoint.longitude]} radius={5} pathOptions={{ color: '#d97706', fillColor: '#f59e0b', fillOpacity: 1 }} />
        </>
      ) : null}
      <MapViewport point={viewportPoint} />
    </MapContainer>
  );
}
