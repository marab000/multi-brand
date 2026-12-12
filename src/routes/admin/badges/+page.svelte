<script lang="ts">
  import { toast } from 'svelte-sonner';
  import { Search, Trash2, ExternalLink, Tags, X } from 'lucide-svelte';
  import { imgUrl } from '$lib/s3Public';
  import { slugify } from '$lib/utils/slugify';
  import { BADGE_DEFS, BADGE_BY_KEY } from '$lib/utils/badgeDefs';

  let { data }: { data: any } = $props();

  type ProductBadge = { key: string; value: string | null };
  type Item = {
    id: string;
    name: string;
    product_type: string | null;
    price_rrc: string | number | null;
    brand: any;
    image_url: string | null;
    badges: ProductBadge[];
  };

  let items = $state<Item[]>(data.items ?? []);

  // ─── левая колонка: поиск товара («как рекомендации») ───
  let query = $state('');
  let results = $state<any[]>([]);
  let searching = $state(false);
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  const isSearchMode = $derived(query.trim().length >= 2);

  // ─── выбранный товар и его плашки ───
  let selected = $state<Item | null>(null);
  let selectedBadges = $state<ProductBadge[]>([]);
  let saving = $state(false);

  const brandName = (b: any) => b?.name ?? '';
  const productPageUrl = (name: string) => '/products/' + slugify(name);
  const badgeLabel = (key: string, value: string | null): string => {
    const def = BADGE_BY_KEY.get(key);
    if (!def) return key;
    if (def.needsValue && value) return (def.format ?? def.label).replace('{v}', value);
    return def.label;
  };

  // список «уже с плашками» — печатаем ≥2 символов, чтобы сразу видеть поиск
  const isListMode = $derived(!isSearchMode);
  const chipsOf = (item: Item) => item.badges.map((b) => badgeLabel(b.key, b.value));

  async function runSearch() {
    const q = query.trim();
    if (q.length < 2) {
      results = [];
      return;
    }
    searching = true;
    try {
      const res = await fetch('/api/admin/product-search?q=' + encodeURIComponent(q));
      if (!res.ok) throw new Error();
      const d = await res.json();
      results = d.products ?? [];
    } catch {
      toast.error('Поиск не сработал, попробуй ещё раз');
    } finally {
      searching = false;
    }
  }

  const onInput = () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 300);
  };

  async function pick(p: any) {
    // если товар уже в списке — редактируем его набор, иначе создаём пустой
    const existing: Item | undefined = items.find((x) => x.id === p.id);
    selected = existing ?? {
      id: p.id,
      name: p.name,
      product_type: p.product_type ?? null,
      price_rrc: p.price_rrc ?? null,
      brand: p.brand ?? null,
      image_url: p.image_url ?? null,
      badges: []
    };
    selectedBadges = selected.badges.map((b) => ({ ...b }));
    query = '';
    results = [];
  }

  function toggleBadge(key: string) {
    const def = BADGE_BY_KEY.get(key);
    if (!def || !selected) return;
    const has = selectedBadges.some((b) => b.key === key);
    if (has) {
      selectedBadges = selectedBadges.filter((b) => b.key !== key);
    } else {
      selectedBadges = [...selectedBadges, { key, value: def.needsValue ? '' : null }];
      if (def.needsValue) {
        setTimeout(() => document.getElementById(`badge-value-${key}`)?.focus(), 0);
      }
    }
    void save();
  }

  let valueSaveTimer: ReturnType<typeof setTimeout> | null = null;
  function setBadgeValue(key: string, value: string) {
    selectedBadges = selectedBadges.map((b) => (b.key === key ? { ...b, value } : b));
    // без этого сейва число в значении плашки не сохраняется: клик-сейв улетает
    // раньше ввода — debounce 400 мс
    if (valueSaveTimer) clearTimeout(valueSaveTimer);
    valueSaveTimer = setTimeout(() => void save(), 400);
  }

  async function save() {
    if (!selected) return;
    saving = true;
    try {
      const res = await fetch('/api/admin/product-badges', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: selected.id, badges: selectedBadges })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.message ?? 'Ошибка сохранения');
      items = d.items ?? [];
      const saved: Item | undefined = items.find((x) => x.id === selected!.id);
      if (saved) {
        selected = saved;
        selectedBadges = saved.badges.map((b) => ({ ...b }));
      }
      if (!selectedBadges.length) selected = null;
    } catch (e: any) {
      toast.error(e?.message ?? 'Не удалось сохранить');
    } finally {
      saving = false;
    }
  }

  async function removeAll(id: string) {
    const item = items.find((x) => x.id === id);
    if (!item) return;
    try {
      const res = await fetch('/api/admin/product-badges', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: id, badges: [] })
      });
      if (!res.ok) throw new Error();
      items = items.filter((x) => x.id !== id);
      if (selected?.id === id) selected = null;
    } catch {
      toast.error('Не удалось снять плашки');
    }
  }
</script>

<svelte:head>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="admin-page">
  <h1>Плашки товаров</h1>
  <p class="page-sub">
    Ручные плашки заменяют все автоматические бейджи на карточке и странице товара
    (Акция/-%, «Хорошая цена», «Распродажа», строку наличия). Цена и перечёркнутая
    РРЦ не зависят от плашек — их задаёт матрица скидок.
  </p>

  <div class="cols">
    <!-- левая колонка: поиск / уже с плашками -->
    <div class="left">
      <div class="search-box">
        <Search size={16} strokeWidth={2} />
        <input
          type="text"
          placeholder={isSearchMode ? 'Результаты поиска…' : 'Найти товар по названию…'}
          bind:value={query}
          oninput={onInput}
        />
        {#if searching}
          <span class="search-hint">ищем…</span>
        {/if}
      </div>

      {#if isSearchMode}
        <div class="results">
          {#each results as p (p.id)}
            <button type="button" class="result-row" onclick={() => pick(p)}>
              {#if p.image_url}
                <img src={imgUrl(p.image_url, 96)} alt="" loading="lazy" />
              {/if}
              <span class="result-name">
                {p.name}
                <small>{brandName(p.brand)}</small>
              </span>
              <Tags size={16} strokeWidth={2} />
            </button>
          {:else}
            <div class="empty">Ничего не найдено</div>
          {/each}
        </div>
      {:else}
        <div class="linked">
          <span class="linked__title">Товары с плашками</span>
          {#if items.length === 0}
            <div class="empty">Пока нет — найди товар поиском и включи нужные плашки.</div>
          {:else}
            {#each items as item (item.id)}
              <div class="linked-row" class:linked-row--active={selected?.id === item.id}>
                <button type="button" class="linked-row__main" onclick={() => pick(item)}>
                  <span class="linked-row__name">{item.name}</span>
                  <span class="linked-row__chips">
                    {#each chipsOf(item) as label (label)}
                      <span class="chip">{label}</span>
                    {/each}
                  </span>
                </button>
                <button
                  type="button"
                  class="linked-row__remove"
                  aria-label="Снять все плашки"
                  onclick={() => removeAll(item.id)}
                >
                  <Trash2 size={14} strokeWidth={2} />
                </button>
              </div>
            {/each}
          {/if}
        </div>
      {/if}
    </div>

    <!-- правая колонка: редактор выбранного товара -->
    <div class="editor">
      {#if selected}
        <div class="editor__head">
          {#if selected.image_url}
            <img class="editor__img" src={imgUrl(selected.image_url, 96)} alt="" />
          {/if}
          <div class="editor__info">
            <a
              class="editor__name"
              href={productPageUrl(selected.name)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {selected.name}
              <ExternalLink size={13} strokeWidth={2} />
            </a>
            <span class="editor__meta">
              {brandName(selected.brand)}{selected.product_type ? ` · ${selected.product_type}` : ''}
            </span>
          </div>
          <button type="button" class="editor__close" aria-label="Закрыть" onclick={() => (selected = null)}>
            <X size={16} strokeWidth={2} />
          </button>
        </div>
        <div class="badge-grid">
          {#each BADGE_DEFS as def (def.key)}
            {@const isOn = selectedBadges.some((b) => b.key === def.key)}
            <div class="badge-row">
              <button
                type="button"
                class="badge-chip"
                class:badge-chip--on={isOn}
                onclick={() => toggleBadge(def.key)}
              >
                {def.label}
              </button>
              {#if isOn && def.needsValue}
                <input
                  id={`badge-value-${def.key}`}
                  class="badge-value"
                  type="text"
                  inputmode="decimal"
                  placeholder={def.key === 'benefit_rub' ? '7000' : '12'}
                  value={selectedBadges.find((b) => b.key === def.key)?.value ?? ''}
                  oninput={(e) => setBadgeValue(def.key, e.currentTarget.value)}
                />
                <span class="badge-suffix">{def.key === 'benefit_rub' ? '₽' : '%'}</span>
              {/if}
            </div>
          {/each}
        </div>
        <p class="editor__hint">
          На фото показываются до 4 плашек не-статусных. Статусные («В наличии», «Под заказ»,
          «Мало осталось») заменяют строку наличия. Сохранение автоматическое.
        </p>
      {:else}
        <div class="editor__placeholder">
          <Tags size={28} strokeWidth={1.6} />
          <p>Найди товар поиском слева — здесь появятся его плашки.</p>
        </div>
      {/if}
    </div>
  </div>
</div>

<style lang="scss">
  .admin-page {
    h1 {
      margin: 0 0 0.375rem;
      font-size: 1.375rem;
      color: #111827;
    }
  }
  .page-sub {
    margin: 0 0 1rem;
    max-width: 46rem;
    font-size: 0.8125rem;
    line-height: 1.5;
    color: #64748b;
  }
  .cols {
    display: grid;
    gap: 1rem;
    @media (min-width: 900px) {
      grid-template-columns: 22rem minmax(0, 1fr);
      align-items: start;
    }
  }
  .search-box {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.625rem 0.875rem;
    border: 0.0938rem solid #e4e7ec;
    border-radius: 0.625rem;
    background: #fff;
    color: #94a3b8;
    input {
      flex: 1;
      border: 0;
      outline: none;
      font-size: 0.875rem;
      color: #111827;
    }
  }
  .search-hint {
    font-size: 0.75rem;
    color: #94a3b8;
  }
  .results,
  .linked {
    margin-top: 0.5rem;
    border: 0.0938rem solid #e4e7ec;
    border-radius: 0.625rem;
    overflow: hidden;
    background: #fff;
  }
  .result-row {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    width: 100%;
    padding: 0.5rem 0.75rem;
    border: 0;
    border-bottom: 0.0625rem solid #f1f5f9;
    background: #fff;
    text-align: left;
    cursor: pointer;
    &:hover {
      background: #f6f8f7;
    }
    img {
      width: 2.25rem;
      height: 2.25rem;
      object-fit: contain;
      border-radius: 0.375rem;
      background: #fafafa;
    }
    .result-name {
      flex: 1;
      display: flex;
      flex-direction: column;
      font-size: 0.8125rem;
      font-weight: 600;
      color: #111827;
      small {
        font-weight: 400;
        color: #64748b;
      }
    }
  }
  .linked__title {
    display: block;
    padding: 0.625rem 0.75rem 0.375rem;
    font-size: 0.75rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #94a3b8;
  }
  .linked-row {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    border-bottom: 0.0625rem solid #f1f5f9;
    &:last-child {
      border-bottom: 0;
    }
    &--active {
      background: rgba(22, 163, 74, 0.06);
    }
    &__main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.25rem;
      padding: 0.5rem 0.75rem;
      border: 0;
      background: none;
      text-align: left;
      cursor: pointer;
    }
    &__name {
      font-size: 0.8125rem;
      font-weight: 600;
      color: #111827;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 100%;
    }
    &__chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem;
    }
    &__remove {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 1.75rem;
      height: 1.75rem;
      margin-right: 0.5rem;
      border: 0;
      border-radius: 999px;
      background: none;
      color: #dc2626;
      cursor: pointer;
      flex-shrink: 0;
      &:hover {
        background: #fef2f2;
      }
    }
  }
  .chip {
    padding: 0.125rem 0.5rem;
    border-radius: 999px;
    background: rgba(22, 163, 74, 0.1);
    color: #166534;
    font-size: 0.6875rem;
    font-weight: 700;
  }
  .empty {
    padding: 0.5rem 0.75rem 0.75rem;
    font-size: 0.8125rem;
    color: #64748b;
  }
  .editor {
    border: 0.0938rem solid #e4e7ec;
    border-radius: 0.75rem;
    background: #fff;
    min-height: 12rem;
  }
  .editor__head {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem;
    border-bottom: 0.0625rem solid #f1f5f9;
  }
  .editor__img {
    width: 3rem;
    height: 3rem;
    object-fit: contain;
    border-radius: 0.5rem;
    background: #fafafa;
    flex-shrink: 0;
  }
  .editor__info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
  }
  .editor__name {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.875rem;
    font-weight: 600;
    color: #111827;
    text-decoration: none;
    &:hover {
      color: #16a34a;
    }
  }
  .editor__meta {
    font-size: 0.75rem;
    color: #64748b;
  }
  .editor__close {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    border: 0;
    border-radius: 0.5rem;
    background: none;
    color: #64748b;
    cursor: pointer;
    &:hover {
      background: #f1f5f9;
    }
  }
  .editor__placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    min-height: 11rem;
    color: #94a3b8;
    p {
      margin: 0;
      font-size: 0.8125rem;
      max-width: 16rem;
      text-align: center;
    }
  }
  .badge-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0.875rem;
  }
  .badge-row {
    display: flex;
    align-items: center;
    gap: 0.3125rem;
  }
  .badge-chip {
    padding: 0.4375rem 0.875rem;
    border: 0.0938rem solid #e4e7ec;
    border-radius: 999px;
    background: #fff;
    font-size: 0.8125rem;
    font-weight: 600;
    color: #111827;
    cursor: pointer;
    transition:
      border-color 0.15s ease,
      background 0.15s ease,
      color 0.15s ease;
    &:hover {
      border-color: #16a34a;
    }
    &--on {
      border-color: #16a34a;
      background: rgba(22, 163, 74, 0.1);
      color: #166534;
    }
  }
  .badge-value {
    width: 4.5rem;
    padding: 0.375rem 0.5rem;
    border: 0.0938rem solid #e4e7ec;
    border-radius: 0.5rem;
    font-size: 0.8125rem;
    outline: none;
    &:focus {
      border-color: #16a34a;
    }
  }
  .badge-suffix {
    font-size: 0.75rem;
    font-weight: 600;
    color: #64748b;
  }
  .editor__hint {
    margin: 0;
    padding: 0 0.875rem 0.875rem;
    font-size: 0.75rem;
    line-height: 1.4;
    color: #94a3b8;
  }
</style>
