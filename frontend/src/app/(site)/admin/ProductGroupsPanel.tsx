"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { productGroups, saveProductGroup, deleteProductGroup, type ProductGroup } from "@/lib/api";
import { useAdminFmt } from "./AdminKit";
import { useCan } from "./RolesPanel";
import s from "./admin.module.css";

export function ProductGroupsPanel() {
  const { t, n, err: fmtErr } = useAdminFmt();
  const can = useCan();
  const canEdit = can("products.edit");

  const [items, setItems] = useState<ProductGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<"tint" | "ppf">("tint");
  const [description, setDescription] = useState("");
  const [archived, setArchived] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await productGroups();
      setItems(res.items);
      setError(null);
    } catch (e) {
      setError(fmtErr(e, "Failed to load product groups."));
    } finally {
      setLoading(false);
    }
  }, [fmtErr]);

  useEffect(() => {
    // Load after the first paint; the list's state is set when the request answers.
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  function resetForm() {
    setEditingId(null);
    setName("");
    setType("tint");
    setDescription("");
    setArchived(false);
  }

  function startEdit(group: ProductGroup) {
    setEditingId(group.id);
    setName(group.name);
    setType(group.type);
    setDescription(group.description ?? "");
    setArchived(group.archived);
    setError(null);
    setStatus(null);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setStatus(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t("Group name is required."));
      return;
    }

    setSaving(true);
    try {
      await saveProductGroup(
        {
          name: trimmedName,
          type,
          description: description.trim() || undefined,
          archived,
        },
        editingId ?? undefined
      );
      resetForm();
      await load();
      setStatus(t("Saved."));
    } catch (err) {
      setError(fmtErr(err, "Failed to save group."));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(group: ProductGroup) {
    if (!window.confirm(t("Delete group “{name}”?", { name: group.name }))) {
      return;
    }
    setError(null);
    setStatus(null);
    setDeletingId(group.id);
    try {
      await deleteProductGroup(group.id);
      if (editingId === group.id) {
        resetForm();
      }
      await load();
    } catch (err) {
      setError(fmtErr(err, "Failed to delete group."));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section>
      <header className={s.panelHead}>
        <div>
          <span className={s.eyebrow}>{t("Products")}</span>
          <h1>{t("Product groups")}</h1>
        </div>
      </header>

      <p className={s.empty}>
        {t("Each film model in Products belongs to a group. When receiving rolls, select the group first and then the model.")}
      </p>

      {error && (
        <p role="alert" className={s.errorText}>
          {error}
        </p>
      )}

      {status && <p role="status">{status}</p>}

      {canEdit && (
        <article className={s.card}>
          <form className={s.adminForm} onSubmit={handleSubmit}>
            <h2>{editingId === null ? t("New group") : t("Edit group")}</h2>

            <div className={s.row2}>
              <label>
                {t("Group name")}
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={100}
                />
              </label>

              <label>
                {t("Type")}
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value === "ppf" ? "ppf" : "tint")}
                >
                  <option value="tint">{t("Window film")}</option>
                  <option value="ppf">PPF</option>
                </select>
              </label>
            </div>

            <label>
              {t("Description")}
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={500}
                rows={3}
              />
            </label>

            <label className={s.switch}>
              <input
                type="checkbox"
                checked={archived}
                onChange={(e) => setArchived(e.target.checked)}
              />
              {t("Archived")}
            </label>

            <div className={s.filters}>
              <button type="submit" className={s.btnPrimary} disabled={saving}>
                {saving ? t("Saving…") : t("Save")}
              </button>
              {editingId !== null && (
                <button
                  type="button"
                  className={s.ghost}
                  onClick={resetForm}
                  disabled={saving}
                >
                  {t("Cancel")}
                </button>
              )}
            </div>
          </form>
        </article>
      )}

      <article className={s.card}>
        {loading ? (
          <p className={s.empty}>{t("Loading…")}</p>
        ) : items.length === 0 ? (
          <p className={s.empty}>{t("No product groups defined.")}</p>
        ) : (
          <table className={s.table}>
            <thead>
              <tr>
                <th>{t("Name")}</th>
                <th>{t("Type")}</th>
                <th>{t("Products")}</th>
                <th>{t("Status")}</th>
                {canEdit && <th>{t("Actions")}</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((group) => (
                <tr key={group.id}>
                  <td>{group.name}</td>
                  <td>{group.type === "ppf" ? "PPF" : t("Window film")}</td>
                  <td>{n(group.products)}</td>
                  <td>
                    {group.archived ? (
                      <span className={s.badge} data-tone="rejected">
                        {t("Archived")}
                      </span>
                    ) : (
                      <span className={s.badge} data-tone="active">
                        {t("Active")}
                      </span>
                    )}
                  </td>
                  {canEdit && (
                    <td>
                      <button
                        type="button"
                        className={s.ghost}
                        onClick={() => startEdit(group)}
                      >
                        {t("Edit")}
                      </button>
                      <button
                        type="button"
                        className={`${s.ghost} ${s.danger}`}
                        onClick={() => void handleDelete(group)}
                        disabled={deletingId === group.id}
                      >
                        {t("Delete")}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </section>
  );
}
