"use client";

// Customer reviews shown on the site: add, edit, show or hide, reorder, delete.
import { useState } from "react";
import type { Testimonial } from "@/lib/admin-api";
import { ApiFailure, api, asFailure } from "./api";
import { movedIds } from "./catalogue-utils";
import { FlipList } from "./FlipList";
import { useResource } from "./hooks";
import { IconDown, IconPlus, IconTrash, IconUp } from "./icons";
import { Badge, Button, ConfirmDialog, Empty, ErrorNote, Field, IconButton, Loading, SaveActions, Segmented, Sheet, TextArea, TextInput, cx, useToast } from "./ui";

type Editing = { type: "new" } | { type: "edit"; item: Testimonial };

export function Testimonials() {
  const toast = useToast();
  const list = useResource<{ items: Testimonial[] }>("/testimonials");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<Testimonial | null>(null);
  const { data, mutate, reload } = list;
  // Moving up or down only changes this draft; the order is sent when Save is pressed.
  const [draftOrder, setDraftOrder] = useState<number[] | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  if (list.error && !data) return <ErrorNote error={list.error} onRetry={reload} />;
  if (!data) return <Loading />;
  const saved = [...data.items].sort((a, b) => a.position - b.position);
  const usable = draftOrder && draftOrder.length === saved.length && saved.every((item) => draftOrder.includes(item.id)) ? draftOrder : null;
  const items = usable ? usable.map((id) => saved.find((item) => item.id === id)!) : saved;
  const ids = items.map((item) => item.id);
  const dirty = usable !== null;

  function move(id: number, step: -1 | 1) {
    setDraftOrder(movedIds(ids, id, step));
  }

  async function saveOrder() {
    setSavingOrder(true);
    try {
      await api.post("/testimonials/reorder", { ids });
      mutate((current) => ({ items: current.items.map((item) => ({ ...item, position: ids.indexOf(item.id) })) }));
      setDraftOrder(null);
      toast("Order saved");
    } catch (error) {
      toast(asFailure(error).message, "error");
    } finally {
      setSavingOrder(false);
    }
  }

  async function toggle(item: Testimonial) {
    if (dirty) return;
    const visible = !item.visible;
    mutate((current) => ({ items: current.items.map((entry) => (entry.id === item.id ? { ...entry, visible } : entry)) }));
    try {
      await api.patch(`/testimonials/${item.id}`, { visible });
    } catch (error) {
      toast(asFailure(error).message, "error");
      reload();
    }
  }

  return (
    <>
      <div className="a-toolbar a-toolbar--end">
        <Button icon={<IconPlus />} onClick={() => setEditing({ type: "new" })}>
          Add review
        </Button>
      </div>

      {items.length === 0 ? (
        <Empty title="No reviews yet">Add what customers say about you.</Empty>
      ) : (
        <>
        {/* components/home/Testimonials.tsx shows the first SHOWN (3). */}
        <p className="a-field__note">The home page shows the first 3 reviews that are not hidden, in this order.</p>
        <div className="a-card a-card--flush">
          <FlipList className="a-list a-tree" order={ids.join(",")}>
            {items.map((item, index) => (
              <li key={item.id} data-flip={item.id} className={cx("a-row a-row--review", !item.visible && "is-hidden")}>
                <button type="button" className="a-row__main" onClick={() => setEditing({ type: "edit", item })} disabled={dirty}>
                  <span className="a-row__text">
                    <span className="a-row__name">
                      {item.name}
                      {item.rating ? <span aria-label={`${item.rating} stars`}> · {"★".repeat(item.rating)}</span> : null}
                    </span>
                    <span className="a-row__quote">{item.text}</span>
                    {!item.visible && <Badge>Hidden</Badge>}
                  </span>
                </button>
                <div className="a-row__actions">
                  <IconButton label={`Move ${item.name} up`} disabled={index === 0} onClick={() => void move(item.id, -1)}>
                    <IconUp />
                  </IconButton>
                  <IconButton label={`Move ${item.name} down`} disabled={index === items.length - 1} onClick={() => void move(item.id, 1)}>
                    <IconDown />
                  </IconButton>
                  <Button variant="ghost" onClick={() => void toggle(item)} disabled={dirty}>
                    {item.visible ? "Hide" : "Show"}
                  </Button>
                </div>
              </li>
            ))}
          </FlipList>
        </div>
        <SaveActions dirty={dirty} saving={savingOrder} saveLabel="Save order" onSave={() => void saveOrder()} onCancel={() => setDraftOrder(null)} />
        </>
      )}

      {editing && (
        <ReviewEditor
          key={editing.type === "new" ? "new" : editing.item.id}
          item={editing.type === "edit" ? editing.item : null}
          onClose={() => setEditing(null)}
          onSaved={reload}
          onDelete={(item) => {
            setEditing(null);
            setDeleting(item);
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete the review by ${deleting.name}?`}
          actionLabel="Delete"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.del(`/testimonials/${deleting.id}`);
            toast("Review deleted");
            reload();
          }}
        >
          <p>It is removed from the site on the next publish.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

// The stars picker: "None" or 1 to 5, as the customer gave on Google.
type Stars = "none" | "1" | "2" | "3" | "4" | "5";
const STARS: { value: Stars; label: string }[] = [
  { value: "none", label: "None" },
  ...(["1", "2", "3", "4", "5"] as const).map((n) => ({ value: n, label: `${n} ★` })),
];

function ReviewEditor({ item, onClose, onSaved, onDelete }: { item: Testimonial | null; onClose: () => void; onSaved: () => void; onDelete: (item: Testimonial) => void }) {
  const toast = useToast();
  const [name, setName] = useState(item?.name ?? "");
  const [text, setText] = useState(item?.text ?? "");
  const savedStars: Stars = item?.rating ? (String(item.rating) as Stars) : "none";
  const [stars, setStars] = useState<Stars>(savedStars);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const dirty = name !== (item?.name ?? "") || text !== (item?.text ?? "") || stars !== savedStars;
  const fieldError = (field: string) => (failure?.field === field ? failure.message : null);

  async function save() {
    setSaving(true);
    setFailure(null);
    try {
      const body = { name: name.trim(), text: text.trim(), rating: stars === "none" ? null : Number(stars) };
      if (item) await api.patch(`/testimonials/${item.id}`, body);
      else await api.post("/testimonials", body);
      toast(item ? "Saved" : "Review added");
      onSaved();
      onClose();
    } catch (error) {
      setFailure(asFailure(error));
      setSaving(false);
    }
  }

  return (
    <Sheet
      title={item ? "Edit review" : "New review"}
      onClose={onClose}
      dirty={dirty}
      saving={saving}
      onSave={save}
      saveLabel={item ? "Save" : "Add"}
      canSave={name.trim().length > 0 && text.trim().length > 0}
      error={failure && !failure.field ? failure.message : null}
    >
      <div className="a-stack">
        <Field label="Name" error={fieldError("name")} hint="As it shows on your Google listing">

          <TextInput value={name} onChange={(event) => setName(event.target.value)} maxLength={80} autoFocus={!item} />
        </Field>
        {/* Not a Field: a <label> round buttons would click the first one when its text is clicked. */}
        <div className={cx("a-field", fieldError("rating") && "a-field--error")}>
          <span className="a-field__label">Stars on Google</span>
          <Segmented label="Stars on Google" value={stars} options={STARS} onChange={setStars} />
          {fieldError("rating") ? (
            <span className="a-field__note a-field__note--error" role="alert">
              {fieldError("rating")}
            </span>
          ) : (
            <span className="a-field__note">The stars the customer gave. None shows no stars.</span>
          )}
        </div>
        <Field label="Review" error={fieldError("text")} hint={`The customer's own words, as on Google · ${text.length} / 500`}>
          <TextArea value={text} onChange={(event) => setText(event.target.value)} maxLength={500} rows={5} />
        </Field>
        {item && (
          <div className="a-sheet__extra">
            <Button variant="danger" className="a-btn--outline" icon={<IconTrash />} onClick={() => onDelete(item)}>
              Delete review
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
