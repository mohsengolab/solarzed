"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { productGroups, saveProductGroup, deleteProductGroup, type ProductGroup } from "@/lib/api";
import { errorText } from "./AdminKit";
import { useCan } from "./RolesPanel";
import s from "./admin.module.css";

export function ProductGroupsPanel() {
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
      setError(errorText(e, "خطا در بارگذاری گروه‌های محصول."));
    } finally {
      setLoading(false);
    }
  }, []);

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
      setError("نام گروه الزامی است.");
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
      setStatus("ذخیره شد.");
    } catch (err) {
      setError(errorText(err, "خطا در ذخیره گروه."));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(group: ProductGroup) {
    if (!window.confirm(`گروه «${group.name}» حذف شود؟`)) {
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
      setError(errorText(err, "خطا در حذف گروه."));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section dir="rtl">
      <header className={s.panelHead}>
        <div>
          <span className={s.eyebrow}>محصولات</span>
          <h1>گروه‌های محصول</h1>
        </div>
      </header>

      <p className={s.empty}>
        هر مدل فیلم در «محصولات» زیر یک گروه قرار می‌گیرد و هنگام دریافت رول، ابتدا گروه و سپس مدل انتخاب می‌شود.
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
            <h2>{editingId === null ? "گروه جدید" : "ویرایش گروه"}</h2>

            <div className={s.row2}>
              <label>
                نام گروه
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={100}
                />
              </label>

              <label>
                نوع
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value === "ppf" ? "ppf" : "tint")}
                >
                  <option value="tint">فیلم شیشه</option>
                  <option value="ppf">PPF</option>
                </select>
              </label>
            </div>

            <label>
              توضیحات
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={500}
                rows={3}
              />
            </label>

            <label>
              <input
                type="checkbox"
                checked={archived}
                onChange={(e) => setArchived(e.target.checked)}
              />
              بایگانی‌شده
            </label>

            <div>
              <button type="submit" className={s.btnPrimary} disabled={saving}>
                {saving ? "در حال ذخیره…" : "ذخیره"}
              </button>
              {editingId !== null && (
                <button
                  type="button"
                  className={s.ghost}
                  onClick={resetForm}
                  disabled={saving}
                >
                  انصراف
                </button>
              )}
            </div>
          </form>
        </article>
      )}

      <article className={s.card}>
        {loading ? (
          <p className={s.empty}>در حال بارگذاری…</p>
        ) : items.length === 0 ? (
          <p className={s.empty}>گروهی ثبت نشده است.</p>
        ) : (
          <table className={s.table}>
            <thead>
              <tr>
                <th>نام</th>
                <th>نوع</th>
                <th>محصولات</th>
                <th>وضعیت</th>
                {canEdit && <th>عملیات</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((group) => (
                <tr key={group.id}>
                  <td>{group.name}</td>
                  <td>{group.type === "ppf" ? "PPF" : "فیلم شیشه"}</td>
                  <td>{group.products.toLocaleString("fa-IR")}</td>
                  <td>
                    {group.archived ? (
                      <span className={s.badge} data-tone="rejected">
                        بایگانی
                      </span>
                    ) : (
                      <span className={s.badge} data-tone="active">
                        فعال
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
                        ویرایش
                      </button>
                      <button
                        type="button"
                        className={`${s.ghost} ${s.danger}`}
                        onClick={() => void handleDelete(group)}
                        disabled={deletingId === group.id}
                      >
                        حذف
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
