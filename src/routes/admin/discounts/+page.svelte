<script lang="ts">
  import { toast } from 'svelte-sonner';
  import { ChevronDown, Percent, Plus, Trash2, X, Search } from 'lucide-svelte';

  type Rule = { brand: string; root: string; group: string; percent: number };

  let { data }: { data: any } = $props();

  let rules = $state<Rule[]>(data.rules ?? []);
  let brands: string[] = $state(data.brands ?? []);
  // дерево категорий как в меню: секции → корни → группы (з.12.2026)
  type GroupOpt = { slug: string; label?: string; name: string };
  type RootNode = { name: string; slug: string; groups: GroupOpt[] };
  type SectionNode = { name: string; roots: RootNode[] };
  const sections: SectionNode[] = data.sections ?? [];

  // ─── выбранный бренд и его правила ───
  let selected = $state<string | null>(null);
  let selectedRules = $state<Rule[]>([]);
  let catFilter = $state('');
  let newBrand = $state('');
  let saving = $state(false);
  // раскрытые корни дерева (slug'и); при включённом фильтре раскрываются все
  let openRoots = $state<Set<string>>(new Set());

  function toggleRoot(slug: string) {
    const next = new Set(openRoots);
    if (next.has(slug)) next.delete(slug);
    else next.add(slug);
    openRoots = next;
  }

  function ruleCountInRoot(brand: string, root: RootNode): number {
    return rules.filter(
      (r) =>
        r.brand.toLowerCase() === brand.toLowerCase() && r.root.toLowerCase() === root.slug
    ).length;
  }

  const ruleBrands = $derived([...new Set(rules.map((r) => r.brand))]);
  const availableBrands = $derived(
    brands.filter((b: string) => !ruleBrands.some((r) => r.toLowerCase() === b.toLowerCase()))
  );

  // фильтр категории: ищет по дереву (секция/корень/группа), совпавшие корни
  // автораскрыты; без фильтра — виден аккордеон открытых корней
  const filteredSections = $derived.by(() => {
    const q = catFilter.trim().toLowerCase();
    if (!q) return sections;
    return sections
      .map((section) => ({
        ...section,
        roots: section.roots
          .map((root) => ({
            ...root,
            groups: root.groups.filter((g) => g.name.toLowerCase().includes(q))
          }))
          .filter((root) => root.groups.length > 0 || root.name.toLowerCase().includes(q))
      }))
      .filter((section) => section.roots.length > 0);
  });
  const isFilterMode = $derived(catFilter.trim().length > 0);

  function percentOf(brand: string, root: string, slug: string): string {
    const rule = selectedRules.find(
      (r) =>
        r.group === slug &&
        r.root.toLowerCase() === root.toLowerCase() &&
        r.brand.toLowerCase() === brand.toLowerCase()
    );
    return rule ? String(rule.percent) : '';
  }

  function setPercent(root: string, slug: string, raw: string) {
    if (!selected) return;
    const value = raw.replace(',', '.').trim();
    // уникальность слота — бренд × корень × группа: slug группы не уникален
    // между корнями (з.12.2026)
    selectedRules = selectedRules.filter((r) => !(r.root === root && r.group === slug));
    const percent = Number(value);
    if (value !== '' && Number.isFinite(percent) && percent > 0 && percent < 100) {
      selectedRules.push({
        brand: selected,
        root,
        group: slug,
        percent: Math.round(percent * 10) / 10
      });
    }
  }

  async function applyOnSite() {
    if (!selected) return;
    saving = true;
    try {
      // правила выбранного бренда заменяем в общей матрице
      const others = rules.filter((r) => r.brand.toLowerCase() !== selected!.toLowerCase());
      const next = [...others, ...selectedRules];
      const res = await fetch('/api/admin/brand-discounts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules: next })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.message ?? 'Ошибка сохранения');
      rules = d.rules ?? [];
      toast.success('Применено на сайте — цены пересчитаны');
    } catch (e: any) {
      toast.error(e?.message ?? 'Не удалось применить');
    } finally {
      saving = false;
    }
  }

  function addBrand() {
    const brand = newBrand.trim();
    if (!brand) return;
    if (ruleBrands.some((r) => r.toLowerCase() === brand.toLowerCase())) return;
    selected = brand;
    selectedRules = [];
    newBrand = '';
    catFilter = '';
  }

  async function removeBrand(brand: string) {
    const next = rules.filter((r) => r.brand.toLowerCase() !== brand.toLowerCase());
    try {
      const res = await fetch('/api/admin/brand-discounts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules: next })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.message ?? 'Ошибка');
      rules = d.rules ?? [];
      if (selected?.toLowerCase() === brand.toLowerCase()) selected = null;
      toast.success(`Скидки бренда ${brand} сняты`);
    } catch (e: any) {
      toast.error(e?.message ?? 'Не удалось убрать бренд');
    }
  }

  function groupLabel(rootSlug: string, groupSlug: string): string {
    for (const section of sections) {
      for (const root of section.roots) {
        if (root.slug !== rootSlug.toLowerCase()) continue;
        const group = root.groups.find((g) => g.slug === groupSlug);
        if (group) return group.name === root.name ? root.name : `${group.name} · ${root.name}`;
      }
    }
    return groupSlug;
  }

  function brandChips(brand: string): string[] {
    return rules
      .filter((r) => r.brand.toLowerCase() === brand.toLowerCase())
      .sort((a, b) => b.percent - a.percent)
      .map((r) => `${groupLabel(r.root, r.group)} ${r.percent}%`);
  }
</script>

<svelte:head>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="admin-page">
  <h1>Матрица скидок</h1>
  <p class="page-sub">
    Бренд × категория → процент. Цена на витрине = РРЦ × (1 − %), РРЦ зачёркивается,
    на карточке бейдж «-p%». Корзинная скидка («Скидка» из настроек) на матричные
    товары не действует — скидки не складываются.
  </p>

  <div class="cols">
    <!-- левая колонка: бренды со скидками + добавление -->
    <div class="left">
      <div class="add-box">
        <Percent size={16} strokeWidth={2} />
        <select class="brand-select" bind:value={newBrand} aria-label="Бренд для матрицы">
          <option value="" disabled hidden>добавить бренд…</option>
          {#each availableBrands as b (b)}
            <option value={b}>{b}</option>
          {/each}
        </select>
        <button type="button" class="btn-add" disabled={!newBrand} onclick={addBrand}>
          <Plus size={15} strokeWidth={2.2} />
        </button>
      </div>

      <div class="linked">
        <span class="linked__title">Бренды со скидками</span>
        {#if ruleBrands.length === 0}
          <div class="empty">Матрица пустая — витрина показывает РРЦ без скидок.</div>
        {:else}
          {#each ruleBrands as brand (brand)}
            <div class="linked-row" class:linked-row--active={selected?.toLowerCase() === brand.toLowerCase()}>
              <button type="button" class="linked-row__main" onclick={() => { selected = brand; selectedRules = rules.filter((r) => r.brand.toLowerCase() === brand.toLowerCase()); catFilter = ''; }}>
                <span class="linked-row__name">{brand}</span>
                <span class="linked-row__chips">
                  {#each brandChips(brand) as label (label)}
                    <span class="chip">{label}</span>
                  {/each}
                </span>
              </button>
              <button
                type="button"
                class="linked-row__remove"
                aria-label={`Убрать бренд ${brand}`}
                onclick={() => removeBrand(brand)}
              >
                <Trash2 size={14} strokeWidth={2} />
              </button>
            </div>
          {/each}
        {/if}
      </div>
    </div>

    <!-- правая колонка: редактор выбранного бренда -->
    <div class="editor">
      {#if selected}
        <div class="editor__head">
          <span class="editor__brand">{selected}</span>
          <span class="editor__count">
            {selectedRules.length ? `скидок: ${selectedRules.length}` : 'скидок нет'}
          </span>
          <button type="button" class="editor__close" aria-label="Закрыть" onclick={() => (selected = null)}>
            <X size={16} strokeWidth={2} />
          </button>
        </div>
        <div class="editor__search">
          <Search size={15} strokeWidth={2} />
          <input type="text" placeholder="Поиск категории…" bind:value={catFilter} />
        </div>
        <div class="tree">
          {#each filteredSections as section (section.name)}
            <div class="tree-section">{section.name}</div>
            {#each section.roots as root (root.slug)}
              {@const isOpen = isFilterMode || openRoots.has(root.slug)}
              {@const rootRules = ruleCountInRoot(selected!, root)}
              <div class="tree-root">
                <button
                  type="button"
                  class="tree-root__row"
                  onclick={() => toggleRoot(root.slug)}
                  aria-expanded={isOpen ? 'true' : 'false'}
                >
                  <span class="tree-root__name">{root.name}</span>
                  <span class="tree-root__meta">
                    {#if rootRules > 0}
                      <span class="tree-root__count">{rootRules}</span>
                    {/if}
                    <ChevronDown
                      size={16}
                      strokeWidth={2.2}
                      class="tree-root__chevron {isOpen ? 'tree-root__chevron-open' : ''}"
                    />
                  </span>
                </button>
                {#if isOpen}
                  <div class="tree-root__groups">
                    {#each root.groups as group (group.slug)}
                      {@const value = percentOf(selected, root.slug, group.slug)}
                      <div class="percent-row" class:percent-row--on={value !== ''}>
                        <label class="percent-label" for={`p-${selected}-${group.slug}`}>
                          {group.name}
                        </label>
                        <div class="percent-input">
                          <input
                            id={`p-${selected}-${root.slug}-${group.slug}`}
                            type="text"
                            inputmode="decimal"
                            placeholder="—"
                            value={value}
                            oninput={(e) => setPercent(root.slug, group.slug, e.currentTarget.value)}
                          />
                          <span>%</span>
                        </div>
                      </div>
                    {:else}
                      <div class="empty">У этого раздела пока нет категорий</div>
                    {/each}
                  </div>
                {/if}
              </div>
            {/each}
          {:else}
            <div class="empty">Категория не найдена</div>
          {/each}
        </div>
        <div class="editor__foot">
          <button type="button" class="btn-apply" disabled={saving} onclick={applyOnSite}>
            {saving ? 'Применяем…' : 'Применить на сайте'}
          </button>
          <span class="editor__foot-hint">без нажатия кнопки изменения не применяются</span>
        </div>
      {:else}
        <div class="editor__placeholder">
          <Percent size={28} strokeWidth={1.6} />
          <p>Выбери бренд слева (или добавь новый) — здесь появится его матрица по категориям.</p>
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
  .add-box {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    max-width: 100%;
    padding: 0.625rem 0.875rem;
    border: 0.0938rem solid #e4e7ec;
    border-radius: 0.625rem;
    background: #fff;
    color: #64748b;
    .brand-select {
      flex: 1;
      min-width: 0; // select не должен раздувать строку длинными названиями брендов
      border: 0;
      outline: none;
      font-size: 0.875rem;
      color: #111827;
      background: #fff;
      text-overflow: ellipsis;
    }
  }
  .btn-add {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    flex-shrink: 0; // кнопка не сжимается и не выезжает под правую колонку
    border: 0;
    border-radius: 0.5rem;
    background: #16a34a;
    color: #fff;
    cursor: pointer;
    &:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
  }
  .linked {
    margin-top: 0.5rem;
    border: 0.0938rem solid #e4e7ec;
    border-radius: 0.625rem;
    overflow: hidden;
    background: #fff;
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
      gap: 0.3125rem;
      padding: 0.5rem 0.75rem;
      border: 0;
      background: none;
      text-align: left;
      cursor: pointer;
    }
    &__name {
      font-size: 0.875rem;
      font-weight: 700;
      color: #111827;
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
    line-height: 1.3;
    // длинные названия («Стиральные и сушильные машины · Встраиваемая техника 11%»)
    // переносятся внутри чипа, а не обрезаются
    white-space: normal;
    overflow-wrap: anywhere;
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
    min-height: 14rem;
    display: flex;
    flex-direction: column;
  }
  .editor__head {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem;
    border-bottom: 0.0625rem solid #f1f5f9;
    .editor__brand {
      flex: 1;
      font-size: 1rem;
      font-weight: 700;
      color: #111827;
    }
    .editor__count {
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
  }
  .editor__search {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0.625rem 0.75rem 0;
    padding: 0.5rem 0.75rem;
    border: 0.0938rem solid #e4e7ec;
    border-radius: 0.625rem;
    color: #94a3b8;
    input {
      flex: 1;
      border: 0;
      outline: none;
      font-size: 0.8125rem;
      color: #111827;
    }
  }
  // дерево категорий (з.12.2026): та же структура, что в меню каталога —
  // секции → корни-аккордеоны → группы с инпутами процентов
  .tree {
    padding: 0.625rem 0.75rem;
    overflow-y: auto;
    max-height: 30rem;
  }
  .tree-section {
    margin: 0.75rem 0 0.375rem;
    font-size: 0.6875rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #94a3b8;
    &:first-child {
      margin-top: 0;
    }
  }
  .tree-root {
    border: 0.0625rem solid #eef0ee;
    border-radius: 0.625rem;
    margin-bottom: 0.375rem;
    overflow: hidden;
    &__row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.625rem;
      width: 100%;
      padding: 0.5625rem 0.75rem;
      border: 0;
      background: none;
      text-align: left;
      cursor: pointer;
      &:hover {
        background: #f8faf8;
      }
    }
    &__name {
      font-size: 0.875rem;
      font-weight: 600;
      color: #111827;
    }
    &__meta {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
    }
    &__count {
      padding: 0.0625rem 0.4375rem;
      border-radius: 999px;
      background: rgba(22, 163, 74, 0.12);
      color: #166534;
      font-size: 0.6875rem;
      font-weight: 700;
    }
    :global(svg) {
      color: #9ca3af;
      transition: transform 0.15s ease;
    }
    :global(.tree-root__chevron-open) {
      transform: rotate(180deg);
      color: #16a34a;
    }
    &__groups {
      padding: 0.25rem 0.75rem 0.625rem;
      border-top: 0.0625rem dashed #eef0ee;
      background: #fafcfa;
    }
  }
  .percent-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.625rem;
    padding: 0.3125rem 0.625rem;
    border-radius: 0.5rem;
    &--on {
      background: rgba(22, 163, 74, 0.07);
    }
  }
  .percent-label {
    flex: 1;
    min-width: 0;
    font-size: 0.8125rem;
    color: #374151;
  }
  .percent-input {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    flex-shrink: 0;
    input {
      width: 3.25rem;
      padding: 0.3125rem 0.5rem;
      border: 0.0938rem solid #e4e7ec;
      border-radius: 0.5rem;
      font-size: 0.8125rem;
      text-align: right;
      outline: none;
      &:focus {
        border-color: #16a34a;
      }
    }
    span {
      font-size: 0.75rem;
      color: #64748b;
    }
  }
  .editor__foot {
    margin-top: auto;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem;
    border-top: 0.0625rem solid #f1f5f9;
  }
  .btn-apply {
    padding: 0.5625rem 1.125rem;
    border: 0;
    border-radius: 0.625rem;
    background: #16a34a;
    color: #fff;
    font-size: 0.8125rem;
    font-weight: 700;
    cursor: pointer;
    &:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
  }
  .editor__foot-hint {
    font-size: 0.75rem;
    color: #94a3b8;
  }
  .editor__placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    flex: 1;
    min-height: 13rem;
    color: #94a3b8;
    p {
      margin: 0;
      font-size: 0.8125rem;
      max-width: 18rem;
      text-align: center;
    }
  }
</style>
