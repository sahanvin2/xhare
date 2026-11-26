'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Badge, Button, EmptyState, FormField, Select, controlClass, useToast } from '@xhare/ui';
import { SriLankaDottedMap } from '@/components/SriLankaDottedMap';
import { adminFetch, useAdminToken } from '@/lib/admin-api';

interface GeoRestrictionRow {
  id: string;
  entityType: string;
  entityId: string;
  countryCode: string;
  reason: string | null;
  createdAt: string;
}

interface GeoOverviewResponse {
  restrictions: GeoRestrictionRow[];
  countryTraffic: Array<{ country: string; views: number }>;
  cityTraffic?: Array<{ city: string; views: number }>;
}

/**
 * Live Geo Traffic & Regional Restrictions backed by PostgreSQL (`geo_restrictions` + `views`).
 */
export default function AdminGeoPage() {
  const token = useAdminToken();
  const toast = useToast();
  const [data, setData] = useState<GeoOverviewResponse>({ restrictions: [], countryTraffic: [], cityTraffic: [] });
  const [loading, setLoading] = useState(true);
  const [countryCode, setCountryCode] = useState('');
  const [entityType, setEntityType] = useState('platform');
  const [entityId, setEntityId] = useState('global');
  const [reason, setReason] = useState('');

  const loadGeo = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await adminFetch<GeoOverviewResponse>('/admin/geo-restrictions', token);
      setData({
        restrictions: Array.isArray(res?.restrictions) ? res.restrictions : [],
        countryTraffic: Array.isArray(res?.countryTraffic) ? res.countryTraffic : [],
        cityTraffic: Array.isArray(res?.cityTraffic) ? res.cityTraffic : [],
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load geo data');
    } finally {
      setLoading(false);
    }
  }, [token, toast]);

  useEffect(() => {
    void loadGeo();
  }, [loadGeo]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const cc = countryCode.trim().toUpperCase();
    if (cc.length !== 2) {
      toast.error('Enter a valid 2-letter ISO country code (e.g. US, LK, GB)');
      return;
    }
    try {
      await adminFetch('/admin/geo-restrictions', token, {
        method: 'POST',
        body: JSON.stringify({ entityType, entityId: entityId.trim() || 'global', countryCode: cc, reason: reason.trim() || undefined }),
      });
      setCountryCode('');
      setReason('');
      toast.success(`Added geo restriction for ${cc}`);
      await loadGeo();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save geo restriction');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await adminFetch(`/admin/geo-restrictions/${id}`, token, { method: 'DELETE' });
      setData((prev) => ({ ...prev, restrictions: prev.restrictions.filter((r) => r.id !== id) }));
      toast.success('Geo restriction removed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove restriction');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-fg">Geo Traffic &amp; Availability</h1>
          <p className="text-sm text-muted">Real viewer geography from PostgreSQL and live regional content restrictions.</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void loadGeo()} loading={loading}>
          Refresh
        </Button>
      </div>

      <SriLankaDottedMap
        cities={(data.cityTraffic ?? []).map((c) => ({ name: c.city, count: c.views }))}
        countries={data.countryTraffic.map((ct) => ({ name: ct.country, count: ct.views }))}
        title="Sri Lanka & Global Traffic Map"
        subtitle="Real viewer geography across Sri Lanka districts and global countries"
        metricLabel="views"
      />

      <form onSubmit={handleAdd} className="grid gap-3 rounded-xl border border-line bg-surface-1 p-4 sm:grid-cols-4 items-end">
        <FormField label="ISO Country (2 letters)" htmlFor="geo-cc">
          <input
            id="geo-cc"
            maxLength={2}
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
            placeholder="e.g. US"
            className={controlClass}
          />
        </FormField>
        <FormField label="Scope" htmlFor="geo-scope">
          <Select
            id="geo-scope"
            value={entityType}
            onChange={setEntityType}
            options={[
              { value: 'platform', label: 'Platform' },
              { value: 'video', label: 'Video ID' },
              { value: 'live', label: 'Live Stream' },
            ]}
          />
        </FormField>
        <FormField label="Reason" htmlFor="geo-reason">
          <input
            id="geo-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Licensing / compliance note"
            className={controlClass}
          />
        </FormField>
        <Button type="submit" variant="danger">Add restriction</Button>
      </form>

      {data.restrictions.length === 0 ? (
        <EmptyState
          icon="globe"
          title="No active geo restrictions"
          description="All countries currently have unrestricted access to Xhare."
        />
      ) : (
        <div className="divide-y divide-line rounded-xl border border-line bg-surface-1">
          {data.restrictions.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-fg">
                  {r.countryCode} · <span className="uppercase text-xs text-muted">{r.entityType} ({r.entityId})</span>
                </p>
                <p className="text-xs text-muted">{r.reason || 'Regional restriction active'}</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => void handleDelete(r.id)}>
                Remove
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
