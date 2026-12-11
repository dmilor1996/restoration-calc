import { html, useEffect, useRef, useState } from './vendor/preact-htm.js';
import { fmtNum, fmtPrice, quoteText, quoteTotalOptions, quoteTotalRows } from './calc.js?v=18';
import { copyText, Icon, Num, Select, Text } from './ui.js';
import { renderQuotePng } from './quote-image.js?v=18';

const UNITS = [{ value: 'percent', label: '%' }, { value: 'rub', label: 'Сумма' }];
const PNG_NAME = 'Расчёт стоимости.png';
const COLS = ['oil', 'lacquer'];
const priceCells = (price, currency) => COLS.map((coat) => html`
  <td key=${coat}>${fmtPrice(price[coat], currency).replace(/^-/, '−')}</td>`);

function AuthorForm({ author, onSave, onCancel }) {
  const [name, setName] = useState(author.name);
  const [phone, setPhone] = useState(author.phone);
  const valid = name.trim() && phone.replace(/\D/g, '').length >= 10;
  return html`
    <div class="quote__author">
      <${Text} label="Имя мастера" value=${name} onChange=${setName} placeholder="Имя и фамилия" />
      <${Text} label="Телефон мастера" value=${phone} onChange=${setPhone} type="tel" />
      <div class="btn-row">
        <button type="button" class="btn btn--primary btn--sm" disabled=${!valid} onClick=${() => onSave({ name: name.trim(), phone: phone.trim() })}>Сохранить подпись</button>
        ${onCancel ? html`<button type="button" class="btn btn--ghost btn--sm" onClick=${onCancel}>Отмена</button>` : null}
      </div>
    </div>`;
}

function base64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.readAsDataURL(file);
  });
}

export function QuoteCard({ quote, settings, discount, upDraft, upSettings, toast, include, onInclude }) {
  const author = settings.quoteAuthor;
  const cur = settings.currency;
  const ready = author.name.trim() && author.phone.replace(/\D/g, '').length >= 10;
  const [editAuthor, setEditAuthor] = useState(false);
  const [asset, setAsset] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const previewRef = useRef(null);
  const currentQuote = useRef(quote);
  currentQuote.current = quote;
  const preview = asset?.quote === quote ? asset : null;
  useEffect(() => {
    if (!asset) return;
    return () => URL.revokeObjectURL(asset.url);
  }, [asset]);
  useEffect(() => {
    setAsset(null);
    return () => { if (currentQuote.current === quote) currentQuote.current = null; };
  }, [quote]);
  useEffect(() => { if (preview) previewRef.current?.scrollIntoView({ block: 'nearest' }); }, [preview]);

  const native = window.Capacitor?.Plugins?.WorkshopQuote;
  const shareData = preview ? { files: [preview.file] } : null;
  const shareable = shareData && (native || navigator.canShare?.(shareData));
  const totalRows = quoteTotalRows(quote);
  const selected = totalRows.filter(({ id }) => id !== 'saving').map(({ id }) => id);
  const toggleTotal = (id, checked) => upDraft((d) => {
    d.quoteTotals = checked ? [...selected, id] : selected.filter((key) => key !== id);
  });

  const generate = async () => {
    if (!ready) {
      setEditAuthor(true);
      return;
    }
    setBusy(true);
    try {
      const blob = await renderQuotePng(quote, cur, author);
      if (currentQuote.current !== quote) return;
      const file = new File([blob], PNG_NAME, { type: 'image/png' });
      setAsset({ quote, file, url: URL.createObjectURL(file) });
    } catch { toast('Не удалось подготовить картинку'); }
    finally { setBusy(false); }
  };
  const share = async () => {
    setSharing(true);
    try {
      if (native) await native.share({ data: await base64(preview.file) });
      else await navigator.share(shareData);
    } catch (error) {
      if (error?.name !== 'AbortError') toast('Не удалось поделиться картинкой');
    } finally { setSharing(false); }
  };
  const save = async () => {
    setSaving(true);
    try {
      await native.save({ data: await base64(preview.file) });
      toast('PNG сохранён');
    } catch (error) {
      if (error?.code !== 'CANCELLED') toast('Не удалось сохранить PNG');
    } finally { setSaving(false); }
  };
  const copy = async () => {
    const ok = await copyText(quoteText(quote, cur));
    toast(ok ? 'Разбивка скопирована' : 'Не удалось скопировать');
  };

  return html`
    <section class="card quote" aria-labelledby="quote-title">
      <h2 id="quote-title">Цены по изделиям</h2>
      <table class="quote__table">
        <thead><tr><th scope="col">Изделие</th><th scope="col">Масло-воск</th><th scope="col">Лак</th></tr></thead>
        <tbody>
          ${quote.rows.map(({ item, name, qty, price }) => html`
            <tr key=${item.id}><th scope="row">${name}${qty !== 1 ? html`<small>${fmtNum(qty)} шт.</small>` : null}</th>
              ${priceCells(price, cur)}</tr>`)}
        </tbody>
        <tfoot>
          ${totalRows.map(({ id, label, method, price }) => html`<tr key=${id} class=${id === 'saving' ? 'quote__off' : ''}>
            <th scope="row">${label}${method ? html`<small>${method}</small>` : null}</th>
            ${priceCells(price, cur)}
          </tr>`)}
        </tfoot>
      </table>
      <div class="fields fields--pair quote__discount">
        <${Num} label="Скидка на заказ" suffix=${discount.unit === 'rub' ? cur : '%'} decimal=${discount.unit !== 'rub'}
          value=${discount.value} onChange=${(value) => upDraft((d) => { d.discount.value = value; })} />
        <${Select} label="Единица скидки" options=${UNITS} value=${discount.unit}
          onChange=${(unit) => upDraft((d) => { d.discount = { unit, value: '' }; })} />
      </div>
      <fieldset class="quote__totals">
        <legend>Итоги в расчёте для клиента</legend>
        ${quoteTotalOptions(quote).map(({ id, label, available }) => html`<label key=${id} class="quote__include">
          <input type="checkbox" checked=${selected.includes(id)} disabled=${available === false || (selected.length === 1 && selected[0] === id)}
            onChange=${(e) => toggleTotal(id, e.currentTarget.checked)} />
          ${label}
        </label>`)}
        <p class="quote__hint">Для физлица и организации НПД учтён в сумме к оплате. Скидка применяется до расчёта этой суммы.</p>
      </fieldset>
      ${quote.incomplete ? html`<p class="quote__hint">Заполните размеры остальных изделий или удалите пустые позиции, чтобы отправить полный расчёт.</p>` : null}
      ${onInclude ? html`<label class="quote__include">
        <input type="checkbox" checked=${include} disabled=${quote.incomplete} onChange=${(e) => onInclude(e.currentTarget.checked)} />
        Добавить разбивку в текст для клиента
      </label>` : null}
      <div class="btn-row quote__actions">
        <button type="button" class="btn btn--ghost btn--sm" onClick=${copy} disabled=${quote.incomplete}>${Icon.copy()} Скопировать разбивку</button>
        ${!editAuthor && !preview ? html`<button type="button" class="btn btn--primary btn--sm"
          disabled=${busy || quote.incomplete} onClick=${generate}>${busy ? 'Подготовка…' : 'Картинка с чертежами'}</button>` : null}
      </div>
      ${editAuthor ? html`
        <p class="quote__hint">Укажите имя и телефон для подписи на чертежах. Они сохраняются в настройках.</p>
        <${AuthorForm} author=${author} onSave=${(value) => { upSettings((s) => { s.quoteAuthor = value; }); setEditAuthor(false); }}
          onCancel=${() => setEditAuthor(false)} />`
        : ready ? html`<button type="button" class="link-btn quote__author-link" onClick=${() => setEditAuthor(true)}>Изменить подпись на чертеже</button>` : null}
      ${preview && !editAuthor ? html`
        <div class="quote__preview" ref=${previewRef}><img src=${preview.url} alt="Расчёт стоимости и чертежи изделий с водяным знаком" /></div>
        <div class="btn-row quote__actions">
          ${shareable ? html`<button type="button" class="btn btn--primary btn--sm" disabled=${sharing} onClick=${share}>${Icon.share()} Поделиться PNG</button>` : null}
          ${native ? html`<button type="button" class="btn btn--ghost btn--sm" disabled=${saving} onClick=${save}>${Icon.save()} Сохранить PNG</button>` : html`<a class=${'btn btn--sm ' + (shareable ? 'btn--ghost' : 'btn--primary')} href=${preview.url} download=${PNG_NAME}>${Icon.save()} Скачать PNG</a>`}
          <button type="button" class="btn btn--ghost btn--sm" onClick=${() => setAsset(null)}>Закрыть просмотр</button>
        </div>` : null}
    </section>`;
}
