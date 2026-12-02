import { useState, type FC } from 'react';
import { Pencil, Plus, Trash2, UserCheck, Users, X } from 'lucide-react';
import type { StoredSavedTraveller } from '../../utils/tokenStorage';

const MAX_SAVED_TRAVELLERS = 6;

interface SavedTravellersCardProps {
  travellers: StoredSavedTraveller[];
  profileName?: string;
  profileGender?: string;
  onChange: (next: StoredSavedTraveller[]) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.trim().slice(0, 2).toUpperCase() || 'TR';
}

function normalizeProfileGender(raw?: string): 'female' | 'male' | 'other' {
  const lower = (raw || '').trim().toLowerCase();
  if (lower === 'female') return 'female';
  if (lower === 'male') return 'male';
  return 'other';
}

export const SavedTravellersCard: FC<SavedTravellersCardProps> = ({
  travellers,
  profileName,
  profileGender,
  onChange,
}) => {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState<'female' | 'male' | 'other'>('female');
  const [formError, setFormError] = useState<string | null>(null);

  const isAtLimit = travellers.length >= MAX_SAVED_TRAVELLERS;
  const normalizedSelfName = (profileName || '').trim().toLowerCase();
  const hasSelfInRoster =
    normalizedSelfName.length > 0 &&
    travellers.some((t) => t.fullName.trim().toLowerCase() === normalizedSelfName);

  const openNewForm = (prefillSelf = false) => {
    if (isAtLimit) return;
    setEditingId(null);
    setFormError(null);
    if (prefillSelf && profileName) {
      setFullName(profileName.trim());
      setAge('');
      setGender(normalizeProfileGender(profileGender));
    } else {
      setFullName('');
      setAge('');
      setGender('female');
    }
    setIsFormOpen(true);
  };

  const openEditForm = (item: StoredSavedTraveller) => {
    setEditingId(item.id);
    setFullName(item.fullName);
    setAge(item.age);
    setGender(item.gender);
    setFormError(null);
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingId(null);
    setFormError(null);
  };

  const handleSaveTraveller = () => {
    const cleanName = fullName.trim();
    const parsedAge = Number(age);

    if (cleanName.length < 2) {
      setFormError('Please enter the passenger full name (minimum 2 characters).');
      return;
    }
    if (!age.trim() || !Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120) {
      setFormError('Please enter a valid age between 1 and 120.');
      return;
    }

    if (editingId) {
      const updated = travellers.map((t) =>
        t.id === editingId
          ? { ...t, fullName: cleanName, age: String(parsedAge), gender }
          : t
      );
      onChange(updated);
      closeForm();
      return;
    }

    if (travellers.length >= MAX_SAVED_TRAVELLERS) {
      setFormError(`Maximum ${MAX_SAVED_TRAVELLERS} passengers can be saved per profile.`);
      return;
    }

    const newItem: StoredSavedTraveller = {
      id: `traveller-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fullName: cleanName,
      age: String(parsedAge),
      gender,
    };
    onChange([...travellers, newItem]);
    closeForm();
  };

  const handleDelete = (id: string) => {
    onChange(travellers.filter((t) => t.id !== id));
    if (editingId === id) {
      closeForm();
    }
  };

  const formatGenderLabel = (g: StoredSavedTraveller['gender']) =>
    g === 'female' ? 'Female' : g === 'male' ? 'Male' : 'Other';

  return (
    <section
      aria-label="Saved travellers roster"
      className="rounded-2xl bg-canvas border border-[#EAE8E4] border-l-[3px] border-l-[#FC7728] p-5 sm:p-6 space-y-5"
    >
      {/* Unified Header + Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-surface border border-[#EAE8E4] text-[#FC7728] flex items-center justify-center shrink-0 mt-0.5">
            <Users className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-sm sm:text-base font-bold text-brand tracking-tight">
                Saved Travellers Roster
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border tabular-nums ${
                  isAtLimit
                    ? 'bg-success-tint border-[#B5E2CB] text-success'
                    : 'bg-surface border-[#EAE8E4] text-ink-muted'
                }`}
              >
                {travellers.length} of {MAX_SAVED_TRAVELLERS} saved
              </span>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed max-w-2xl">
              Save your regular co-travellers (Name, Age &amp; Gender) here before booking—at checkout, fill all passenger details in one click without typing manually.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!hasSelfInRoster && profileName && !isAtLimit && (
            <button
              type="button"
              onClick={() => openNewForm(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface hover:bg-surface-2 border border-[#EAE8E4] text-xs font-bold text-brand transition-colors cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#FC7728]" aria-hidden="true" />
              <span>Add Myself</span>
            </button>
          )}
          <button
            type="button"
            disabled={isAtLimit}
            onClick={() => openNewForm(false)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              isAtLimit
                ? 'bg-surface-2 text-ink-muted border border-[#EAE8E4] cursor-not-allowed'
                : 'bg-accent hover:bg-accent-hover text-on-accent shadow-2xs cursor-pointer'
            }`}
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
            <span>{isAtLimit ? 'Limit Reached (6)' : 'Add Traveller'}</span>
          </button>
        </div>
      </div>

      {/* Inline Add / Edit Sub-Panel */}
      {isFormOpen && (
        <div className="rounded-xl p-4 sm:p-5 bg-surface border border-[#EAE8E4] shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-bold text-brand">
              {editingId ? 'Edit Saved Passenger' : 'New Co-Traveller Profile'}
            </span>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Close passenger form"
              className="w-7 h-7 rounded-full bg-surface-2 hover:bg-surface-3 text-ink-muted hover:text-brand flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
            <div className="sm:col-span-6 space-y-1">
              <label htmlFor="saved-traveller-name" className="text-xs font-semibold text-ink">
                Full Name
              </label>
              <input
                id="saved-traveller-name"
                type="text"
                placeholder="e.g., Ananya Sen"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-canvas border border-[#EAE8E4] text-xs sm:text-sm font-medium text-brand focus:bg-surface focus:ring-2 focus:ring-brand/15 focus:border-brand outline-none transition-all"
              />
            </div>

            <div className="grid grid-cols-2 sm:contents gap-3">
              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="saved-traveller-age" className="text-xs font-semibold text-ink">
                  Age
                </label>
                <input
                  id="saved-traveller-age"
                  type="number"
                  min={1}
                  max={120}
                  inputMode="numeric"
                  placeholder="Age"
                  value={age}
                  onChange={(e) => {
                    setAge(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-canvas border border-[#EAE8E4] text-xs sm:text-sm font-medium text-brand focus:bg-surface focus:ring-2 focus:ring-brand/15 focus:border-brand outline-none transition-all tabular-nums"
                />
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="saved-traveller-gender" className="text-xs font-semibold text-ink">
                  Gender
                </label>
                <select
                  id="saved-traveller-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'female' | 'male' | 'other')}
                  className="w-full px-3 py-2.5 rounded-xl bg-canvas border border-[#EAE8E4] text-xs sm:text-sm font-medium text-brand focus:bg-surface focus:ring-2 focus:ring-brand/15 focus:border-brand outline-none transition-all cursor-pointer"
                >
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
          </div>

          {formError && (
            <p className="text-xs font-semibold text-danger">{formError}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={closeForm}
              className="px-4 py-2 rounded-xl bg-surface hover:bg-surface-2 border border-[#EAE8E4] text-xs font-bold text-ink-muted hover:text-brand transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveTraveller}
              className="px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer"
            >
              {editingId ? 'Update Traveller' : 'Save Traveller'}
            </button>
          </div>
        </div>
      )}

      {/* Divider + Integrated Body */}
      <div className="pt-4 border-t border-[#EAE8E4]">
        {travellers.length === 0 ? (
          <div className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-ink-muted">
            <span>
              <strong className="text-brand font-semibold">No travellers saved yet.</strong> Use{' '}
              <em>Add Myself</em> or <em>+ Add Traveller</em> above to build your 6-person booking list.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {travellers.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl bg-surface border border-[#EAE8E4] hover:border-brand/25 transition-colors flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-surface-2 border border-[#EAE8E4] text-brand flex items-center justify-center font-bold text-xs shrink-0">
                    {getInitials(item.fullName)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-brand truncate">
                      {item.fullName}
                    </div>
                    <div className="text-[11px] font-medium text-ink-muted tabular-nums">
                      Age {item.age} • {formatGenderLabel(item.gender)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditForm(item)}
                    aria-label={`Edit ${item.fullName}`}
                    className="w-8 h-8 rounded-lg hover:bg-surface-2 text-ink-muted hover:text-brand flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label={`Remove ${item.fullName}`}
                    className="w-8 h-8 rounded-lg hover:bg-danger-tint/60 text-ink-muted hover:text-danger flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
