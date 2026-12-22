/*
 *   This content is licensed according to the W3C Software License at
 *   https://www.w3.org/Consortium/Legal/2015/copyright-software-and-document
 */

'use strict';

// Named actions for the multi-select combobox
const MultiSelectActions = {
  Close: 0,
  CloseKeep: 1,
  CloseBlur: 2,
  First: 3,
  Last: 4,
  Next: 5,
  Open: 6,
  PageDown: 7,
  PageUp: 8,
  Previous: 9,
  SelectAllToggle: 10,
  SelectNext: 11,
  SelectPrevious: 12,
  SelectToEnd: 13,
  SelectToStart: 14,
  Toggle: 15,
  Type: 16,
};

const PAGE_STEP = 5;
const TYPEAHEAD_TIMEOUT_MS = 500;

/*
 * Helper functions
 */

// filter option labels that begin with the filter string, case-insensitive
function filterOptions(options = [], filter = '') {
  const normalized = filter.toLowerCase();
  return options.filter(
    (option) => option.toLowerCase().indexOf(normalized) === 0
  );
}

// map a key press to an action depending on whether the popup is open
function getActionFromKey(event, menuOpen) {
  const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
  const isPrintable =
    key.length === 1 && key !== ' ' && !altKey && !ctrlKey && !metaKey;

  if (!menuOpen) {
    if (
      key === 'Enter' ||
      key === ' ' ||
      (key === 'ArrowDown' && altKey && !ctrlKey && !metaKey)
    ) {
      return MultiSelectActions.Open;
    }
    if (key === 'ArrowDown' && !altKey && !ctrlKey && !metaKey && !shiftKey) {
      return MultiSelectActions.Next;
    }
    if (key === 'ArrowUp' && !altKey && !ctrlKey && !metaKey && !shiftKey) {
      return MultiSelectActions.Previous;
    }
    if (key === 'Home' && !altKey && !ctrlKey && !metaKey && !shiftKey) {
      return MultiSelectActions.First;
    }
    if (key === 'End' && !altKey && !ctrlKey && !metaKey && !shiftKey) {
      return MultiSelectActions.Last;
    }
    if (isPrintable) {
      return MultiSelectActions.Type;
    }
    return undefined;
  }

  // Popup listbox is open
  if (key === 'Escape') {
    return MultiSelectActions.Close;
  }
  if (key === 'Enter' || (key === 'ArrowUp' && altKey)) {
    return MultiSelectActions.CloseKeep;
  }
  if (key === 'Tab') {
    return MultiSelectActions.CloseBlur;
  }
  if (key === ' ' && !altKey && !ctrlKey && !metaKey) {
    return MultiSelectActions.Toggle;
  }
  if (
    key.toLowerCase() === 'a' &&
    ctrlKey &&
    !altKey &&
    !metaKey &&
    !shiftKey
  ) {
    return MultiSelectActions.SelectAllToggle;
  }
  if (key === 'Home' && ctrlKey && shiftKey && !altKey && !metaKey) {
    return MultiSelectActions.SelectToStart;
  }
  if (key === 'End' && ctrlKey && shiftKey && !altKey && !metaKey) {
    return MultiSelectActions.SelectToEnd;
  }
  if (key === 'ArrowDown' && shiftKey && !altKey && !ctrlKey && !metaKey) {
    return MultiSelectActions.SelectNext;
  }
  if (key === 'ArrowUp' && shiftKey && !altKey && !ctrlKey && !metaKey) {
    return MultiSelectActions.SelectPrevious;
  }
  if (key === 'ArrowDown' && !altKey && !ctrlKey && !metaKey && !shiftKey) {
    return MultiSelectActions.Next;
  }
  if (key === 'ArrowUp' && !altKey && !ctrlKey && !metaKey && !shiftKey) {
    return MultiSelectActions.Previous;
  }
  if (key === 'Home' && !altKey && !ctrlKey && !metaKey && !shiftKey) {
    return MultiSelectActions.First;
  }
  if (key === 'End' && !altKey && !ctrlKey && !metaKey && !shiftKey) {
    return MultiSelectActions.Last;
  }
  if (key === 'PageUp' && !altKey && !ctrlKey && !metaKey && !shiftKey) {
    return MultiSelectActions.PageUp;
  }
  if (key === 'PageDown' && !altKey && !ctrlKey && !metaKey && !shiftKey) {
    return MultiSelectActions.PageDown;
  }
  if (isPrintable) {
    return MultiSelectActions.Type;
  }

  return undefined;
}

// return the index of a matching option starting at startIndex (wrapping around)
// repeated single letters (e.g. "pp") cycle through options starting with that letter
function getIndexByLetter(labels, filter, startIndex = 0) {
  if (!labels.length || !filter) {
    return -1;
  }

  const orderedLabels = [
    ...labels.slice(startIndex),
    ...labels.slice(0, startIndex),
  ];
  const firstMatch = filterOptions(orderedLabels, filter)[0];
  const allSameLetter = filter
    .split('')
    .every((letter) => letter === filter[0]);

  if (firstMatch) {
    return labels.indexOf(firstMatch);
  }
  if (allSameLetter) {
    const matches = filterOptions(orderedLabels, filter[0]);
    if (matches.length) {
      return labels.indexOf(matches[0]);
    }
  }
  return -1;
}

// check if an element is visible in the browser viewport
function isElementInView(element) {
  const rect = element.getBoundingClientRect();
  return (
    rect.top >= 0 &&
    rect.left >= 0 &&
    rect.bottom <=
      (window.innerHeight || document.documentElement.clientHeight) &&
    rect.right <= (window.innerWidth || document.documentElement.clientWidth)
  );
}

// check if an element is currently scrollable
function isScrollable(element) {
  return element && element.clientHeight < element.scrollHeight;
}

// scroll parent so activeElement is fully visible inside it
function maintainScrollVisibility(activeElement, scrollParent) {
  const { offsetHeight, offsetTop } = activeElement;
  const { offsetHeight: parentOffsetHeight, scrollTop } = scrollParent;

  const isAbove = offsetTop < scrollTop;
  const isBelow = offsetTop + offsetHeight > scrollTop + parentOffsetHeight;

  if (isAbove) {
    scrollParent.scrollTo(0, offsetTop);
  } else if (isBelow) {
    scrollParent.scrollTo(0, offsetTop - parentOffsetHeight + offsetHeight);
  }
}

/*
 * MultiSelectCombobox Component
 */
const MultiSelectCombobox = function (el) {
  this.el = el;
  this.labelEl = el.querySelector('.combo-label');
  this.comboEl = el.querySelector('[role="combobox"]');
  this.toggleEl = el.querySelector('.combo-toggle-icon');
  this.listboxEl = el.querySelector('[role="listbox"]');
  this.popupOptions = [...this.listboxEl.querySelectorAll('[role="option"]')];
  this.optionLabels = this.popupOptions.map((opt) =>
    this.getOptionLabelText(opt)
  );

  this.idBase = this.comboEl.id || 'combo';
  this.placeholderText =
    this.comboEl.getAttribute('data-placeholder') || 'Choose toppings';

  // state
  this.open = false;
  this.activePopupIndex = 0;
  this.activeCollapsedIndex = -1;
  this.savedSelectedIndices = [];
  this.searchString = '';
  this.searchTimeout = null;
  this.ignoreBlur = false;

  if (this.el && this.comboEl && this.listboxEl && this.popupOptions.length) {
    this.init();
  }
};

MultiSelectCombobox.prototype.init = function () {
  this.renderCollapsedOptions();

  if (this.labelEl) {
    this.labelEl.addEventListener('click', this.onLabelClick.bind(this));
  }
  this.comboEl.addEventListener('keydown', this.onComboKeyDown.bind(this));
  this.comboEl.addEventListener('click', this.onComboClick.bind(this));
  this.comboEl.addEventListener('focus', this.onComboFocus.bind(this));
  this.comboEl.addEventListener('blur', this.onComboBlur.bind(this));

  if (this.toggleEl) {
    this.toggleEl.addEventListener('mousedown', (event) => {
      event.preventDefault();
    });
    this.toggleEl.addEventListener('click', this.onToggleClick.bind(this));
  }

  this.listboxEl.addEventListener('mousedown', (event) => {
    event.preventDefault();
  });

  this.popupOptions.forEach((optionEl, index) => {
    optionEl.addEventListener('click', (event) => {
      event.stopPropagation();
      this.onPopupOptionClick(index);
    });
  });

  document.addEventListener('mousedown', this.onDocumentMouseDown.bind(this));
};

MultiSelectCombobox.prototype.getOptionLabelText = function (optionEl) {
  const labelEl = optionEl.querySelector('.option-label');
  return (labelEl ? labelEl.textContent : optionEl.textContent).trim();
};

MultiSelectCombobox.prototype.getSelectedIndices = function () {
  const selected = [];
  this.popupOptions.forEach((optionEl, index) => {
    if (optionEl.getAttribute('aria-selected') === 'true') {
      selected.push(index);
    }
  });
  return selected;
};

MultiSelectCombobox.prototype.getCollapsedOptions = function () {
  return [
    ...this.comboEl.querySelectorAll('[role="option"]:not(.combo-placeholder)'),
  ];
};

MultiSelectCombobox.prototype.getSearchString = function (char) {
  if (typeof this.searchTimeout === 'number') {
    window.clearTimeout(this.searchTimeout);
  }
  this.searchTimeout = window.setTimeout(() => {
    this.searchString = '';
  }, TYPEAHEAD_TIMEOUT_MS);

  this.searchString += char;
  return this.searchString;
};

MultiSelectCombobox.prototype.clearSearch = function () {
  if (typeof this.searchTimeout === 'number') {
    window.clearTimeout(this.searchTimeout);
    this.searchTimeout = null;
  }
  this.searchString = '';
};

// Mirror currently selected popup options into the combobox in popup order
MultiSelectCombobox.prototype.renderCollapsedOptions = function () {
  const selectedIndices = this.getSelectedIndices();
  this.comboEl.innerHTML = '';

  if (selectedIndices.length === 0) {
    const emptyOption = document.createElement('div');
    emptyOption.setAttribute('role', 'option');
    emptyOption.setAttribute('aria-selected', 'false');
    emptyOption.id = `${this.idBase}-empty`;
    emptyOption.className = 'combo-selected-option combo-placeholder';
    emptyOption.textContent = this.placeholderText;
    this.comboEl.appendChild(emptyOption);
    this.activeCollapsedIndex = -1;
    if (!this.open) {
      this.comboEl.removeAttribute('aria-activedescendant');
    }
    return;
  }

  selectedIndices.forEach((popupIndex) => {
    const sourceOption = this.popupOptions[popupIndex];
    const labelSource = sourceOption.querySelector('.option-label');
    const clonedOption = document.createElement('div');
    clonedOption.setAttribute('role', 'option');
    clonedOption.setAttribute('aria-selected', 'true');
    clonedOption.id = `${this.idBase}-selected-${popupIndex}`;
    clonedOption.className = 'combo-selected-option';
    clonedOption.dataset.optionIndex = String(popupIndex);

    // Clone inner label content without duplicating IDs or popup checkbox icon
    if (labelSource) {
      const clonedNodes = [...labelSource.childNodes].map((node) =>
        node.cloneNode(true)
      );
      clonedNodes.forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          node.removeAttribute('id');
          node
            .querySelectorAll('[id]')
            .forEach((child) => child.removeAttribute('id'));
        }
        clonedOption.appendChild(node);
      });
    } else {
      clonedOption.textContent = sourceOption.textContent.trim();
    }

    this.comboEl.appendChild(clonedOption);
  });

  if (this.activeCollapsedIndex >= selectedIndices.length) {
    this.activeCollapsedIndex = selectedIndices.length - 1;
  }

  if (!this.open && this.activeCollapsedIndex >= 0) {
    this.setCollapsedActiveOption(this.activeCollapsedIndex);
  }
};

MultiSelectCombobox.prototype.setCollapsedActiveOption = function (index) {
  const collapsedOptions = this.getCollapsedOptions();
  collapsedOptions.forEach((opt) => opt.classList.remove('option-current'));

  if (index < 0 || index >= collapsedOptions.length) {
    this.activeCollapsedIndex = -1;
    this.comboEl.removeAttribute('aria-activedescendant');
    return;
  }

  this.activeCollapsedIndex = index;
  const activeOption = collapsedOptions[index];
  activeOption.classList.add('option-current');
  this.comboEl.setAttribute('aria-activedescendant', activeOption.id);
};

MultiSelectCombobox.prototype.setPopupActiveOption = function (index) {
  const clamped = Math.max(0, Math.min(index, this.popupOptions.length - 1));
  this.activePopupIndex = clamped;

  this.popupOptions.forEach((opt) => opt.classList.remove('option-current'));
  const activeOption = this.popupOptions[clamped];
  activeOption.classList.add('option-current');
  this.comboEl.setAttribute('aria-activedescendant', activeOption.id);

  if (isScrollable(this.listboxEl)) {
    maintainScrollVisibility(activeOption, this.listboxEl);
  }
  if (!isElementInView(activeOption)) {
    activeOption.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
};

MultiSelectCombobox.prototype.setOptionSelected = function (index, selected) {
  this.popupOptions[index].setAttribute(
    'aria-selected',
    selected ? 'true' : 'false'
  );
};

MultiSelectCombobox.prototype.toggleOption = function (index) {
  const current =
    this.popupOptions[index].getAttribute('aria-selected') === 'true';
  this.setOptionSelected(index, !current);
  this.renderCollapsedOptions();
};

MultiSelectCombobox.prototype.selectRangeFromCurrent = function (targetIndex) {
  const start = Math.min(this.activePopupIndex, targetIndex);
  const end = Math.max(this.activePopupIndex, targetIndex);
  for (let i = start; i <= end; i += 1) {
    this.setOptionSelected(i, true);
  }
  this.renderCollapsedOptions();
};

MultiSelectCombobox.prototype.toggleSelectAll = function () {
  const allSelected =
    this.getSelectedIndices().length === this.popupOptions.length;
  const nextState = !allSelected;
  for (let i = 0; i < this.popupOptions.length; i += 1) {
    this.setOptionSelected(i, nextState);
  }
  this.renderCollapsedOptions();
};

MultiSelectCombobox.prototype.openPopup = function (targetPopupIndex = null) {
  if (this.open) {
    return;
  }

  this.clearSearch();
  this.savedSelectedIndices = this.getSelectedIndices();
  this.open = true;

  this.comboEl.setAttribute('aria-expanded', 'true');
  if (this.toggleEl) {
    this.toggleEl.setAttribute('aria-expanded', 'true');
  }
  this.el.classList.add('open');

  // Remove visual focus highlight from collapsed option chips while open
  this.getCollapsedOptions().forEach((opt) =>
    opt.classList.remove('option-current')
  );

  let focusIndex = 0;
  if (typeof targetPopupIndex === 'number') {
    focusIndex = targetPopupIndex;
  } else {
    const collapsedOptions = this.getCollapsedOptions();
    if (
      this.activeCollapsedIndex >= 0 &&
      this.activeCollapsedIndex < collapsedOptions.length
    ) {
      const matched = Number(
        collapsedOptions[this.activeCollapsedIndex].dataset.optionIndex
      );
      if (!Number.isNaN(matched)) {
        focusIndex = matched;
      }
    }
  }

  this.setPopupActiveOption(focusIndex);
  this.comboEl.focus();
};

MultiSelectCombobox.prototype.closePopup = function (revert = false) {
  if (!this.open) {
    return;
  }

  this.clearSearch();

  if (revert) {
    const savedSet = new Set(this.savedSelectedIndices);
    this.popupOptions.forEach((_, index) => {
      this.setOptionSelected(index, savedSet.has(index));
    });
  }

  this.open = false;
  this.comboEl.setAttribute('aria-expanded', 'false');
  if (this.toggleEl) {
    this.toggleEl.setAttribute('aria-expanded', 'false');
  }
  this.el.classList.remove('open');

  this.popupOptions.forEach((opt) => opt.classList.remove('option-current'));
  this.renderCollapsedOptions();

  const collapsedOptions = this.getCollapsedOptions();
  if (collapsedOptions.length > 0) {
    this.setCollapsedActiveOption(0);
  } else {
    this.setCollapsedActiveOption(-1);
  }

  if (!isElementInView(this.comboEl)) {
    this.comboEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
};

MultiSelectCombobox.prototype.onLabelClick = function () {
  this.comboEl.focus();
};

MultiSelectCombobox.prototype.onComboFocus = function () {
  if (this.open) {
    return;
  }
  const collapsedOptions = this.getCollapsedOptions();
  if (collapsedOptions.length > 0) {
    const nextIndex =
      this.activeCollapsedIndex >= 0 &&
      this.activeCollapsedIndex < collapsedOptions.length
        ? this.activeCollapsedIndex
        : 0;
    this.setCollapsedActiveOption(nextIndex);
  } else {
    this.setCollapsedActiveOption(-1);
  }
};

MultiSelectCombobox.prototype.onComboBlur = function () {
  if (this.ignoreBlur) {
    this.ignoreBlur = false;
    return;
  }
  if (this.open) {
    this.closePopup(false);
  }
};

MultiSelectCombobox.prototype.onDocumentMouseDown = function (event) {
  if (this.open && !this.el.contains(event.target)) {
    this.closePopup(false);
  }
};

MultiSelectCombobox.prototype.onComboClick = function (event) {
  if (this.open) {
    this.closePopup(false);
    return;
  }

  const clickedChip = event.target.closest(
    '.combo-selected-option:not(.combo-placeholder)'
  );
  if (clickedChip && this.comboEl.contains(clickedChip)) {
    const optionIndex = Number(clickedChip.dataset.optionIndex);
    this.openPopup(Number.isNaN(optionIndex) ? null : optionIndex);
    return;
  }

  this.openPopup();
};

MultiSelectCombobox.prototype.onToggleClick = function (event) {
  event.stopPropagation();
  if (this.open) {
    this.closePopup(false);
    this.comboEl.focus();
  } else {
    this.openPopup();
  }
};

MultiSelectCombobox.prototype.onPopupOptionClick = function (index) {
  this.setPopupActiveOption(index);
  this.toggleOption(index);
  this.comboEl.focus();
};

MultiSelectCombobox.prototype.onCollapsedType = function (letter) {
  const collapsedOptions = this.getCollapsedOptions();
  if (collapsedOptions.length < 2) {
    return;
  }

  const labels = collapsedOptions.map((opt) => opt.textContent.trim());
  const searchString = this.getSearchString(letter);
  const startIndex = this.activeCollapsedIndex + 1;
  const matchIndex = getIndexByLetter(labels, searchString, startIndex);

  if (matchIndex >= 0) {
    this.setCollapsedActiveOption(matchIndex);
  } else {
    this.clearSearch();
  }
};

MultiSelectCombobox.prototype.onPopupType = function (letter) {
  const searchString = this.getSearchString(letter);
  const startIndex = (this.activePopupIndex + 1) % this.popupOptions.length;
  const matchIndex = getIndexByLetter(
    this.optionLabels,
    searchString,
    startIndex
  );

  if (matchIndex >= 0) {
    this.setPopupActiveOption(matchIndex);
  } else {
    this.clearSearch();
  }
};

MultiSelectCombobox.prototype.onComboKeyDown = function (event) {
  const action = getActionFromKey(event, this.open);
  if (action === undefined) {
    return;
  }

  if (!this.open) {
    const collapsedCount = this.getCollapsedOptions().length;
    switch (action) {
      case MultiSelectActions.Open:
        event.preventDefault();
        this.openPopup();
        return;
      case MultiSelectActions.Next:
        event.preventDefault();
        if (collapsedCount >= 2) {
          this.setCollapsedActiveOption(
            Math.min(collapsedCount - 1, this.activeCollapsedIndex + 1)
          );
        }
        return;
      case MultiSelectActions.Previous:
        event.preventDefault();
        if (collapsedCount >= 2) {
          this.setCollapsedActiveOption(
            Math.max(0, this.activeCollapsedIndex - 1)
          );
        }
        return;
      case MultiSelectActions.First:
        event.preventDefault();
        if (collapsedCount >= 2) {
          this.setCollapsedActiveOption(0);
        }
        return;
      case MultiSelectActions.Last:
        event.preventDefault();
        if (collapsedCount >= 2) {
          this.setCollapsedActiveOption(collapsedCount - 1);
        }
        return;
      case MultiSelectActions.Type:
        event.preventDefault();
        this.onCollapsedType(event.key);
        return;
    }
    return;
  }

  // Popup listbox is open
  const maxIndex = this.popupOptions.length - 1;
  switch (action) {
    case MultiSelectActions.Close:
      event.preventDefault();
      this.closePopup(true);
      return;
    case MultiSelectActions.CloseKeep:
      event.preventDefault();
      this.closePopup(false);
      return;
    case MultiSelectActions.CloseBlur:
      // Allow Tab/Shift+Tab to move focus normally
      this.closePopup(false);
      return;
    case MultiSelectActions.Next:
      event.preventDefault();
      this.setPopupActiveOption(Math.min(maxIndex, this.activePopupIndex + 1));
      return;
    case MultiSelectActions.Previous:
      event.preventDefault();
      this.setPopupActiveOption(Math.max(0, this.activePopupIndex - 1));
      return;
    case MultiSelectActions.First:
      event.preventDefault();
      this.setPopupActiveOption(0);
      return;
    case MultiSelectActions.Last:
      event.preventDefault();
      this.setPopupActiveOption(maxIndex);
      return;
    case MultiSelectActions.PageUp:
      event.preventDefault();
      this.setPopupActiveOption(Math.max(0, this.activePopupIndex - PAGE_STEP));
      return;
    case MultiSelectActions.PageDown:
      event.preventDefault();
      this.setPopupActiveOption(
        Math.min(maxIndex, this.activePopupIndex + PAGE_STEP)
      );
      return;
    case MultiSelectActions.Toggle:
      event.preventDefault();
      this.toggleOption(this.activePopupIndex);
      return;
    case MultiSelectActions.SelectNext:
      event.preventDefault();
      this.setPopupActiveOption(Math.min(maxIndex, this.activePopupIndex + 1));
      this.setOptionSelected(this.activePopupIndex, true);
      this.renderCollapsedOptions();
      return;
    case MultiSelectActions.SelectPrevious:
      event.preventDefault();
      this.setPopupActiveOption(Math.max(0, this.activePopupIndex - 1));
      this.setOptionSelected(this.activePopupIndex, true);
      this.renderCollapsedOptions();
      return;
    case MultiSelectActions.SelectToStart:
      event.preventDefault();
      this.selectRangeFromCurrent(0);
      return;
    case MultiSelectActions.SelectToEnd:
      event.preventDefault();
      this.selectRangeFromCurrent(maxIndex);
      return;
    case MultiSelectActions.SelectAllToggle:
      event.preventDefault();
      this.toggleSelectAll();
      return;
    case MultiSelectActions.Type:
      event.preventDefault();
      this.onPopupType(event.key);
      return;
  }
};

window.addEventListener('load', function () {
  const comboEls = document.querySelectorAll('.js-combo-multi');
  comboEls.forEach((el) => {
    new MultiSelectCombobox(el);
  });
});
