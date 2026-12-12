<script lang="ts">
  import { toast } from 'svelte-sonner';
  import { Save } from 'lucide-svelte';

  let { data } = $props<{ data: { settings: Record<string, string>; allBrands: string[] } }>();

  let contacts = $state((() => {
    try {
      return JSON.parse(data.settings?.site_contacts ?? '{}');
    } catch {
      return {};
    }
  })() as { phoneDigits?: string; tgLink?: string; maxLink?: string; pavelName?: string; pavelPhone?: string; email?: string });

  const originalContacts = JSON.stringify(contacts);
  let isSaving = $state(false);

  const hasChanges = $derived(JSON.stringify(contacts) !== originalContacts);

  async function save() {
    isSaving = true;
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          site_contacts: {
            phoneDigits: contacts.phoneDigits ?? '',
            tgLink: contacts.tgLink ?? '',
            maxLink: contacts.maxLink ?? '',
            pavelName: contacts.pavelName ?? '',
            pavelPhone: contacts.pavelPhone ?? '',
            email: contacts.email ?? ''
          }
        })
      });
      if (!res.ok) throw new Error('Save failed');
      toast.success('Настройки сохранены');
    } catch {
      toast.error('Ошибка сохранения');
    }
    isSaving = false;
  }
</script>

<div class="settings-admin">
  <h1>Контакты сайта</h1>

  <div class="settings-card">
    <div class="setting-info mb-3">
      <span class="setting-label">Контакты сайта</span>
      <span class="setting-hint">
        Телефон, мессенджеры и менеджер на сайте, в КП и письмах. Телефон — с восьмёрки,
        11 цифр. Пустое поле = значение по умолчанию.
      </span>
    </div>

    <div class="contacts-grid">
      <label class="contact-field">
        <span>Телефон</span>
        <input type="text" placeholder="88001019771" bind:value={contacts.phoneDigits} />
      </label>
      <label class="contact-field">
        <span>Email</span>
        <input type="text" placeholder="shop@mail.ru" bind:value={contacts.email} />
      </label>
      <label class="contact-field">
        <span>Ссылка Telegram</span>
        <input type="text" placeholder="https://t.me/..." bind:value={contacts.tgLink} />
      </label>
      <label class="contact-field">
        <span>Ссылка MAX</span>
        <input type="text" placeholder="https://max.ru/u/..." bind:value={contacts.maxLink} />
      </label>
      <label class="contact-field">
        <span>Менеджер — имя</span>
        <input type="text" placeholder="Павел" bind:value={contacts.pavelName} />
      </label>
      <label class="contact-field">
        <span>Менеджер — телефон</span>
        <input type="text" placeholder="+79276707817" bind:value={contacts.pavelPhone} />
      </label>
    </div>
  </div>

  <div class="settings-actions">
    <button class="btn-save" onclick={save} disabled={isSaving || !hasChanges}>
      <Save size={17} strokeWidth={2.2} />
      {isSaving ? 'Сохранение...' : 'Сохранить'}
    </button>
  </div>
</div>

<style lang="scss">
  .settings-admin {
    max-width: 720px;
  }
  h1 {
    font-size: 22px;
    font-weight: 700;
    margin: 0 0 20px;
  }
  .mt-4 {
    margin-top: 16px;
  }
  .settings-card {
    padding: $sp-4;
    border: 1px solid #eee;
    border-radius: 14px;
    background: #fff;
  }
  .setting-info {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .setting-label {
    font-size: 15px;
    font-weight: 700;
    color: #111827;
  }
  .setting-hint {
    font-size: 13px;
    color: #94a3b8;
    line-height: 1.4;
  }
  .mb-3 {
    margin-bottom: 14px;
  }
  .contacts-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.75rem;
  }
  .contact-field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    span {
      font-size: 0.78125rem;
      color: #64748b;
    }
    input {
      width: 100%;
      padding: 0.625rem 0.875rem;
      border: 1.5px solid #e4e7ec;
      border-radius: 0.625rem;
      font-size: 0.875rem;
      outline: none;
      &:focus {
        border-color: $green;
      }
    }
  }
  .settings-actions {
    margin-top: 20px;
    display: flex;
    justify-content: stretch;
  }
  .btn-save {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    gap: 8px;
    height: 44px;
    padding: 0 22px;
    border: none;
    border-radius: 10px;
    background: $green;
    color: #fff;
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
    &:hover:not(:disabled) {
      filter: brightness(0.92);
    }
    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }

  @media (min-width: 640px) {
    .settings-card {
      padding: $sp-6;
    }
    .contacts-grid {
      grid-template-columns: 1fr 1fr;
    }
    .settings-actions {
      justify-content: flex-end;
    }
    .btn-save {
      width: auto;
      justify-content: flex-start;
    }
  }
</style>

<svelte:head>
  <title>Контакты — MULTIBRAND</title>
</svelte:head>
