import { createContext, useContext, useState, type ReactNode } from 'react'

export type Lang = 'pl' | 'uk' | 'en'

const KEY = 'wydatki-lang'

export const LOCALES: Record<Lang, string> = {
  pl: 'pl-PL',
  uk: 'uk-UA',
  en: 'en-GB',
}

function pluralForm(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return `${n} ${one}`
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} ${few}`
  return `${n} ${many}`
}

const pl = {
  appTitle: 'Wydatki domowe',
  tabs: {
    add: 'Dodaj',
    list: 'Transakcje',
    import: 'Import',
    shared: 'Wspólne',
    budget: 'Budżet',
    settings: 'Ustawienia',
  },
  common: {
    expense: 'Wydatek',
    income: 'Przychód',
    transfer: 'Przelew',
    expenses: 'Wydatki',
    incomes: 'Przychody',
    account: 'Konto',
    currency: 'Waluta',
    fromAccount: 'Z konta',
    toAccount: 'Na konto',
    receivedAmount: 'Kwota otrzymana',
    saveTransfer: 'Zapisz przelew',
    transferSaved: 'Zapisano przelew',
    otherCurrencies: 'Inne waluty',
    today: 'Dziś',
    yesterday: 'Wczoraj',
    undo: 'Cofnij',
    save: 'Zapisz',
    edit: 'Edytuj',
    delete: 'Usuń',
    close: 'Zamknij',
    copy: 'Kopiuj',
    done: 'Gotowe',
    date: 'Data',
    amount: 'Kwota',
    category: 'Kategoria',
    chooseCategory: 'Wybierz kategorię…',
    deletedCategory: '(usunięta kategoria)',
    prevMonth: 'Poprzedni miesiąc',
    nextMonth: 'Następny miesiąc',
    backupSaved: 'Kopia zapisana',
  },
  add: {
    enterAmountFirst: 'Najpierw wpisz kwotę',
    enterAmountPlaceholder: 'Wpisz kwotę',
    invalidAmount: 'Niepoprawna kwota',
    notePlaceholder: 'Komentarz (opcjonalnie)',
    hint: 'Wpisz kwotę i stuknij kategorię. Transakcja zapisze się od razu.',
    recent: 'Ostatnio dodane',
    spentToday: 'Dziś wydano',
    chooseSubcat: (amt: string) => `${amt}: wybierz podkategorię`,
  },
  calc: {
    title: 'Kalkulator',
    openAria: 'Otwórz kalkulator',
    clear: 'Wyczyść',
    backspace: 'Usuń znak',
    apply: (amt: string) => `Wstaw ${amt}`,
    applyEmpty: 'Wstaw kwotę',
  },
  tx: {
    searchPlaceholder: 'Szukaj: notatka, kategoria, kwota',
    count: (n: number) => (n === 1 ? '1 transakcja' : pluralForm(n, 'transakcja', 'transakcje', 'transakcji')),
    emptyMonth: 'Brak transakcji w tym miesiącu.',
    deleted: 'Usunięto transakcję',
    saved: 'Zapisano zmiany',
    editIncome: 'Edytuj przychód',
    editExpense: 'Edytuj wydatek',
    amountLabel: 'Kwota (zł)',
    noteLabel: 'Komentarz / notatka',
    notePlaceholder: 'np. Biedronka, prezent dla mamy',
  },
  import: {
    title: 'Import wyciągu PDF',
    hint: 'Obsługiwane formaty: Bank Millennium oraz Trade Republic. Przetwarzanie odbywa się lokalnie na Twoim urządzeniu.',
    pickFiles: '📥 Wybierz pliki PDF',
    processing: 'Przetwarzanie PDF…',
    copiedError: 'Skopiowano treść błędu',
    queueTitle: (n: number) => `Do sprawdzenia (${n})`,
    clearQueue: 'Wyczyść kolejkę',
    clearQueueConfirm: (n: number) => `Usunąć wszystkie ${n} pozycji z kolejki „Do sprawdzenia”?`,
    queueCleared: 'Wyczyszczono kolejkę',
    approveMatched: (n: number) => `Zatwierdź dopasowane (${n})`,
    emptyQueue: 'Kolejka jest pusta. Zaimportuj wyciąg PDF powyżej.',
    swipeApprove: '✓ Zatwierdź',
    skip: 'Pomiń',
    approve: 'Zatwierdź',
    notePlaceholder: 'Komentarz / opis…',
    noteAria: 'Komentarz',
    noRule: 'Brak reguły — wybierz kategorię',
    changedManually: 'Zmieniono ręcznie',
    rememberPrompt: 'Zapamiętać regułę dla podobnych?',
    keywordPlaceholder: 'Słowo kluczowe',
    remember: 'Zapamiętaj',
    rulesTitle: (n: number) => `Reguły kategoryzacji (${n})`,
    skipTransfer: 'Pomiń (transfer)',
    deleteRuleAria: 'Usuń regułę',
    importDone: (added: number, banks: string, dup: number) =>
      `Zaimportowano ${added} z ${banks}${dup > 0 ? ` (pominięto duplikaty: ${dup})` : ''}`,
    approvedCount: (n: number) => `Zatwierdzono ${n} pozycji`,
    approvedOne: 'Zatwierdzono transakcję',
    skippedOne: 'Pominięto transakcję',
    ruleSaved: (pattern: string, extra: number) =>
      `Zapisano regułę „${pattern}”${extra > 0 ? ` (dopasowano jeszcze ${extra})` : ''}`,
    ruleIgnore: (pattern: string) => `Pominięcie: „${pattern}”`,
    ruleMatch: (pattern: string) => `Reguła: „${pattern}”`,
    unknownFormat: (name: string) =>
      `Nie rozpoznano formatu wyciągu w pliku „${name}”. Obsługiwane: Bank Millennium i Trade Republic (PDF).`,
    noTransactions: (name: string, bank: string, sample: string) =>
      `Nie znaleziono transakcji w pliku „${name}” (bank: ${bank}).\n\nPodgląd linii PDF:\n${sample}`,
  },
  budget: {
    planPlaceholder: 'plan',
    planAria: 'Plan',
    noPlan: 'bez planu',
    missingAmount: (amt: string) => `brakuje ${amt}`,
    planReached: 'plan osiągnięty',
    remainingAmount: (amt: string) => `zostało ${amt}`,
    overPlanAmount: (amt: string) => `ponad plan o ${amt}`,
    lastBackupDate: (date: string) => `Ostatnia kopia zapasowa: ${date}`,
    noBackupYet: 'Nie masz jeszcze kopii zapasowej.',
    makeBackup: 'Zrób kopię',
    balance: 'Bilans',
    fromPlan: (amt: string) => `z planu ${amt}`,
    editPlan: '✏️ Edytuj plan',
    copyFrom: (monthName: string) => `Kopiuj z ${monthName}`,
    copyConfirm: (month: string, prevMonth: string) => `Nadpisać plan na ${month} planem z ${prevMonth}?`,
    copiedPlan: (n: number) => `Skopiowano plan (${n} pozycji)`,
    editHint:
      'Plan możesz ustawić dla całej grupy albo dla podkategorii. Jeśli grupa nie ma własnego planu, liczy się suma planów podkategorii (Σ).',
  },
  settings: {
    categories: 'Kategorie',
    categoriesMenu: '🗂️ Kategorie',
    newCategory: '+ Nowa kategoria',
    newCategoryTitle: 'Nowa kategoria',
    editCategoryTitle: 'Edytuj kategorię',
    name: 'Nazwa',
    iconEmoji: 'Ikona (emoji)',
    parentGroup: 'Grupa nadrzędna',
    noParent: '— brak (kategoria główna) —',
    moveTxPrompt: (n: number) => `Przy usuwaniu: przenieś ${n} transakcji do`,
    moveTxAlert: (n: number) => `Wybierz, dokąd przenieść ${n} transakcji z tej kategorii.`,
    hasChildrenAlert: 'Ta grupa ma podkategorie. Najpierw je usuń lub przenieś do innej grupy.',
    deleteCatConfirm: (name: string) => `Usunąć kategorię „${name}”?`,
    catAdded: 'Dodano kategorię',
    catSaved: 'Zapisano kategorię',
    catDeleted: 'Usunięto kategorię',
    moveUpAria: 'W górę',
    moveDownAria: 'W dół',
    appearance: 'Wygląd',
    themeAuto: 'Auto',
    themeLight: 'Jasny',
    themeDark: 'Ciemny',
    appearanceHint: 'W trybie Auto motyw zmienia się automatycznie wraz z ustawieniem systemu (iOS / macOS).',
    language: 'Język',
    languageHint: 'Zmienia język interfejsu. Nazwy własnych kategorii pozostają bez zmian.',
    backup: 'Kopia zapasowa',
    backupHint:
      'Dane są zapisane tylko na tym urządzeniu. Na iPhonie wybierz „Zachowaj w Plikach” → iCloud Drive. Przywrócisz kopię z tego samego pliku, także na innym urządzeniu.',
    backupMeta: (last: string, count: number) => `Ostatnia kopia: ${last} · transakcji: ${count}`,
    never: 'nigdy',
    saveBackup: 'Zapisz kopię zapasową',
    restoreFromFile: 'Przywróć z pliku…',
    exportCsv: 'Eksportuj transakcje do CSV (Numbers)',
    restoreConfirm: (when: string, count: number) =>
      `Przywrócić kopię z ${when}? (${count} transakcji)\n\nObecne dane na tym urządzeniu zostaną zastąpione.`,
    restoreSuccess: 'Przywrócono kopię',
    restoreFailed: (msg: string) => `Nie udało się wczytać kopii: ${msg}`,
    about: 'O aplikacji',
    aboutText: (persisted: boolean | null) =>
      `Wydatki domowe v${__APP_VERSION__} · Pamięć trwała: ${persisted === null ? 'nieznana' : persisted ? 'tak' : 'nie (zainstaluj na ekranie początkowym)'}`,
  },
  accounts: {
    menu: '💳 Konta',
    title: 'Konta',
    newAccount: '+ Nowe konto',
    newTitle: 'Nowe konto',
    editTitle: 'Edytuj konto',
    name: 'Nazwa',
    currency: 'Waluta',
    initialBalance: 'Saldo początkowe',
    archived: 'Archiwalne',
    added: 'Dodano konto',
    saved: 'Zapisano konto',
    deleted: 'Usunięto konto',
    deleteConfirm: (name: string) => `Usunąć konto „${name}”?`,
    sameAccountWarn: 'Wybierz inne konto docelowe',
  },
  moneyok: {
    importBtn: 'Importuj z MoneyOK (.csv)',
    exportBtn: 'Eksportuj do MoneyOK (.csv)',
    importDone: (added: number, dup: number, accs: number, cats: number) =>
      `MoneyOK: dodano ${added}${dup > 0 ? `, duplikaty: ${dup}` : ''}${accs > 0 ? `, konta: +${accs}` : ''}${cats > 0 ? `, kategorie: +${cats}` : ''}`,
    exportDone: 'Wyeksportowano plik MoneyOK',
    importFailed: (msg: string) => `Błąd importu MoneyOK: ${msg}`,
  },
  backup: {
    invalidFile: 'To nie jest plik kopii aplikacji Wydatki.',
    csvHeader: 'Data;Typ;Kwota;Grupa;Kategoria;Notatka',
    csvExpense: 'Wydatek',
    csvIncome: 'Przychód',
  },
}

type Translations = typeof pl

const uk: Translations = {
  appTitle: 'Домашні витрати',
  tabs: {
    add: 'Додати',
    list: 'Транзакції',
    import: 'Імпорт',
    shared: 'Спільні',
    budget: 'Бюджет',
    settings: 'Налаштування',
  },
  common: {
    expense: 'Витрата',
    income: 'Дохід',
    transfer: 'Переказ',
    expenses: 'Витрати',
    incomes: 'Доходи',
    account: 'Рахунок',
    currency: 'Валюта',
    fromAccount: 'З рахунку',
    toAccount: 'На рахунок',
    receivedAmount: 'Отримана сума',
    saveTransfer: 'Зберегти переказ',
    transferSaved: 'Переказ збережено',
    otherCurrencies: 'Інші валюти',
    today: 'Сьогодні',
    yesterday: 'Вчора',
    undo: 'Скасувати',
    save: 'Зберегти',
    edit: 'Редагувати',
    delete: 'Видалити',
    close: 'Закрити',
    copy: 'Копіювати',
    done: 'Готово',
    date: 'Дата',
    amount: 'Сума',
    category: 'Категорія',
    chooseCategory: 'Виберіть категорію…',
    deletedCategory: '(видалена категорія)',
    prevMonth: 'Попередній місяць',
    nextMonth: 'Наступний місяць',
    backupSaved: 'Копію збережено',
  },
  add: {
    enterAmountFirst: 'Спочатку введіть суму',
    enterAmountPlaceholder: 'Введіть суму',
    invalidAmount: 'Некоректна сума',
    notePlaceholder: 'Коментар (необов’язково)',
    hint: 'Введіть суму й натисніть категорію. Транзакція збережеться одразу.',
    recent: 'Останні записи',
    spentToday: 'Сьогодні витрачено',
    chooseSubcat: (amt: string) => `${amt}: виберіть підкатегорію`,
  },
  calc: {
    title: 'Калькулятор',
    openAria: 'Відкрити калькулятор',
    clear: 'Очистити',
    backspace: 'Видалити символ',
    apply: (amt: string) => `Вставити ${amt}`,
    applyEmpty: 'Вставити суму',
  },
  tx: {
    searchPlaceholder: 'Пошук: нотатка, категорія, сума',
    count: (n: number) => pluralForm(n, 'транзакція', 'транзакції', 'транзакцій'),
    emptyMonth: 'У цьому місяці немає транзакцій.',
    deleted: 'Транзакцію видалено',
    saved: 'Зміни збережено',
    editIncome: 'Редагувати дохід',
    editExpense: 'Редагувати витрату',
    amountLabel: 'Сума (zł)',
    noteLabel: 'Коментар / нотатка',
    notePlaceholder: 'напр. Biedronka, подарунок для мами',
  },
  import: {
    title: 'Імпорт виписки PDF',
    hint: 'Підтримувані формати: Bank Millennium та Trade Republic. Обробка відбувається локально на вашому пристрої.',
    pickFiles: '📥 Вибрати файли PDF',
    processing: 'Обробка PDF…',
    copiedError: 'Текст помилки скопійовано',
    queueTitle: (n: number) => `На перевірці (${n})`,
    clearQueue: 'Очистити чергу',
    clearQueueConfirm: (n: number) => `Видалити всі ${n} записів із черги «На перевірці»?`,
    queueCleared: 'Чергу очищено',
    approveMatched: (n: number) => `Підтвердити розпізнані (${n})`,
    emptyQueue: 'Черга порожня. Імпортуйте виписку PDF вище.',
    swipeApprove: '✓ Підтвердити',
    skip: 'Пропустити',
    approve: 'Підтвердити',
    notePlaceholder: 'Коментар / опис…',
    noteAria: 'Коментар',
    noRule: 'Немає правила — виберіть категорію',
    changedManually: 'Змінено вручну',
    rememberPrompt: 'Запам’ятати правило для схожих?',
    keywordPlaceholder: 'Ключове слово',
    remember: 'Запам’ятати',
    rulesTitle: (n: number) => `Правила категоризації (${n})`,
    skipTransfer: 'Пропустити (переказ)',
    deleteRuleAria: 'Видалити правило',
    importDone: (added: number, banks: string, dup: number) =>
      `Імпортовано ${added} з ${banks}${dup > 0 ? ` (пропущено дублікатів: ${dup})` : ''}`,
    approvedCount: (n: number) => `Підтверджено ${n} записів`,
    approvedOne: 'Транзакцію підтверджено',
    skippedOne: 'Транзакцію пропущено',
    ruleSaved: (pattern: string, extra: number) =>
      `Збережено правило «${pattern}»${extra > 0 ? ` (застосовано ще до ${extra})` : ''}`,
    ruleIgnore: (pattern: string) => `Пропуск: «${pattern}»`,
    ruleMatch: (pattern: string) => `Правило: «${pattern}»`,
    unknownFormat: (name: string) =>
      `Не вдалося розпізнати формат виписки у файлі «${name}». Підтримуються: Bank Millennium і Trade Republic (PDF).`,
    noTransactions: (name: string, bank: string, sample: string) =>
      `Не знайдено транзакцій у файлі «${name}» (банк: ${bank}).\n\nФрагмент рядків PDF:\n${sample}`,
  },
  budget: {
    planPlaceholder: 'план',
    planAria: 'План',
    noPlan: 'без плану',
    missingAmount: (amt: string) => `бракує ${amt}`,
    planReached: 'план досягнуто',
    remainingAmount: (amt: string) => `залишилось ${amt}`,
    overPlanAmount: (amt: string) => `понад план на ${amt}`,
    lastBackupDate: (date: string) => `Остання резервна копія: ${date}`,
    noBackupYet: 'У вас ще немає резервної копії.',
    makeBackup: 'Зробити копію',
    balance: 'Баланс',
    fromPlan: (amt: string) => `з плану ${amt}`,
    editPlan: '✏️ Редагувати план',
    copyFrom: (monthName: string) => `Копіювати з ${monthName}`,
    copyConfirm: (month: string, prevMonth: string) => `Перезаписати план на ${month} планом за ${prevMonth}?`,
    copiedPlan: (n: number) => `Скопійовано план (${n} позицій)`,
    editHint:
      'План можна задати для всієї групи або для підкатегорій. Якщо група не має власного плану, рахується сума планів підкатегорій (Σ).',
  },
  settings: {
    categories: 'Категорії',
    categoriesMenu: '🗂️ Категорії',
    newCategory: '+ Нова категорія',
    newCategoryTitle: 'Нова категорія',
    editCategoryTitle: 'Редагувати категорію',
    name: 'Назва',
    iconEmoji: 'Іконка (emoji)',
    parentGroup: 'Батьківська група',
    noParent: '— немає (основна категорія) —',
    moveTxPrompt: (n: number) => `При видаленні: перенести ${n} транзакцій до`,
    moveTxAlert: (n: number) => `Виберіть, куди перенести ${n} транзакцій з цієї категорії.`,
    hasChildrenAlert: 'У цієї групи є підкатегорії. Спочатку видаліть або перенесіть їх в іншу групу.',
    deleteCatConfirm: (name: string) => `Видалити категорію «${name}»?`,
    catAdded: 'Категорію додано',
    catSaved: 'Категорію збережено',
    catDeleted: 'Категорію видалено',
    moveUpAria: 'Вгору',
    moveDownAria: 'Вниз',
    appearance: 'Вигляд',
    themeAuto: 'Авто',
    themeLight: 'Світла',
    themeDark: 'Темна',
    appearanceHint: 'У режимі Авто тема змінюється автоматично разом із налаштуваннями системи (iOS / macOS).',
    language: 'Мова',
    languageHint: 'Змінює мову інтерфейсу. Назви власних категорій залишаються без змін.',
    backup: 'Резервна копія',
    backupHint:
      'Дані зберігаються лише на цьому пристрої. На iPhone виберіть «Зберегти у Файли» → iCloud Drive. Відновити копію можна з того самого файлу, зокрема на іншому пристрої.',
    backupMeta: (last: string, count: number) => `Остання копія: ${last} · транзакцій: ${count}`,
    never: 'ніколи',
    saveBackup: 'Зберегти резервну копію',
    restoreFromFile: 'Відновити з файлу…',
    exportCsv: 'Експортувати транзакції в CSV (Numbers)',
    restoreConfirm: (when: string, count: number) =>
      `Відновити копію від ${when}? (${count} транзакцій)\n\nПоточні дані на цьому пристрої буде замінено.`,
    restoreSuccess: 'Копію відновлено',
    restoreFailed: (msg: string) => `Не вдалося завантажити копію: ${msg}`,
    about: 'Про застосунок',
    aboutText: (persisted: boolean | null) =>
      `Домашні витрати v${__APP_VERSION__} · Постійне сховище: ${persisted === null ? 'невідомо' : persisted ? 'так' : 'ні (додайте на початковий екран)'}`,
  },
  accounts: {
    menu: '💳 Рахунки',
    title: 'Рахунки',
    newAccount: '+ Новий рахунок',
    newTitle: 'Новий рахунок',
    editTitle: 'Редагувати рахунок',
    name: 'Назва',
    currency: 'Валюта',
    initialBalance: 'Початковий баланс',
    archived: 'Архівний',
    added: 'Рахунок додано',
    saved: 'Рахунок збережено',
    deleted: 'Рахунок видалено',
    deleteConfirm: (name: string) => `Видалити рахунок «${name}»?`,
    sameAccountWarn: 'Виберіть інший рахунок призначення',
  },
  moneyok: {
    importBtn: 'Імпорт із MoneyOK (.csv)',
    exportBtn: 'Експорт у MoneyOK (.csv)',
    importDone: (added: number, dup: number, accs: number, cats: number) =>
      `MoneyOK: додано ${added}${dup > 0 ? `, дублікати: ${dup}` : ''}${accs > 0 ? `, рахунки: +${accs}` : ''}${cats > 0 ? `, категорії: +${cats}` : ''}`,
    exportDone: 'Експортовано файл MoneyOK',
    importFailed: (msg: string) => `Помилка імпорту MoneyOK: ${msg}`,
  },
  backup: {
    invalidFile: 'Це не файл резервної копії застосунку Wydatki.',
    csvHeader: 'Дата;Тип;Сума;Група;Категорія;Нотатка',
    csvExpense: 'Витрата',
    csvIncome: 'Дохід',
  },
}

const en: Translations = {
  appTitle: 'Home Expenses',
  tabs: {
    add: 'Add',
    list: 'Transactions',
    import: 'Import',
    shared: 'Shared',
    budget: 'Budget',
    settings: 'Settings',
  },
  common: {
    expense: 'Expense',
    income: 'Income',
    transfer: 'Transfer',
    expenses: 'Expenses',
    incomes: 'Income',
    account: 'Account',
    currency: 'Currency',
    fromAccount: 'From account',
    toAccount: 'To account',
    receivedAmount: 'Received amount',
    saveTransfer: 'Save transfer',
    transferSaved: 'Transfer saved',
    otherCurrencies: 'Other currencies',
    today: 'Today',
    yesterday: 'Yesterday',
    undo: 'Undo',
    save: 'Save',
    edit: 'Edit',
    delete: 'Delete',
    close: 'Close',
    copy: 'Copy',
    done: 'Done',
    date: 'Date',
    amount: 'Amount',
    category: 'Category',
    chooseCategory: 'Choose category…',
    deletedCategory: '(deleted category)',
    prevMonth: 'Previous month',
    nextMonth: 'Next month',
    backupSaved: 'Backup saved',
  },
  add: {
    enterAmountFirst: 'Enter an amount first',
    enterAmountPlaceholder: 'Enter amount',
    invalidAmount: 'Invalid amount',
    notePlaceholder: 'Note (optional)',
    hint: 'Enter an amount and tap a category. The transaction saves immediately.',
    recent: 'Recently added',
    spentToday: 'Spent today',
    chooseSubcat: (amt: string) => `${amt}: choose a subcategory`,
  },
  calc: {
    title: 'Calculator',
    openAria: 'Open calculator',
    clear: 'Clear',
    backspace: 'Backspace',
    apply: (amt: string) => `Use ${amt}`,
    applyEmpty: 'Use amount',
  },
  tx: {
    searchPlaceholder: 'Search: note, category, amount',
    count: (n: number) => (n === 1 ? '1 transaction' : `${n} transactions`),
    emptyMonth: 'No transactions this month.',
    deleted: 'Transaction deleted',
    saved: 'Changes saved',
    editIncome: 'Edit income',
    editExpense: 'Edit expense',
    amountLabel: 'Amount (PLN)',
    noteLabel: 'Comment / note',
    notePlaceholder: 'e.g. Biedronka, gift for mom',
  },
  import: {
    title: 'Import PDF statement',
    hint: 'Supported formats: Bank Millennium and Trade Republic. Processing runs locally on your device.',
    pickFiles: '📥 Choose PDF files',
    processing: 'Processing PDF…',
    copiedError: 'Error details copied',
    queueTitle: (n: number) => `To review (${n})`,
    clearQueue: 'Clear queue',
    clearQueueConfirm: (n: number) => `Delete all ${n} items from the “To review” queue?`,
    queueCleared: 'Queue cleared',
    approveMatched: (n: number) => `Approve matched (${n})`,
    emptyQueue: 'The queue is empty. Import a PDF statement above.',
    swipeApprove: '✓ Approve',
    skip: 'Skip',
    approve: 'Approve',
    notePlaceholder: 'Comment / description…',
    noteAria: 'Comment',
    noRule: 'No rule — choose a category',
    changedManually: 'Changed manually',
    rememberPrompt: 'Remember rule for similar ones?',
    keywordPlaceholder: 'Keyword',
    remember: 'Remember',
    rulesTitle: (n: number) => `Categorization rules (${n})`,
    skipTransfer: 'Skip (transfer)',
    deleteRuleAria: 'Delete rule',
    importDone: (added: number, banks: string, dup: number) =>
      `Imported ${added} from ${banks}${dup > 0 ? ` (duplicates skipped: ${dup})` : ''}`,
    approvedCount: (n: number) => `Approved ${n} items`,
    approvedOne: 'Transaction approved',
    skippedOne: 'Transaction skipped',
    ruleSaved: (pattern: string, extra: number) =>
      `Saved rule “${pattern}”${extra > 0 ? ` (matched ${extra} more)` : ''}`,
    ruleIgnore: (pattern: string) => `Skip: “${pattern}”`,
    ruleMatch: (pattern: string) => `Rule: “${pattern}”`,
    unknownFormat: (name: string) =>
      `Unrecognized statement format in “${name}”. Supported: Bank Millennium and Trade Republic (PDF).`,
    noTransactions: (name: string, bank: string, sample: string) =>
      `No transactions found in “${name}” (bank: ${bank}).\n\nPDF lines preview:\n${sample}`,
  },
  budget: {
    planPlaceholder: 'plan',
    planAria: 'Plan',
    noPlan: 'no plan',
    missingAmount: (amt: string) => `${amt} short`,
    planReached: 'plan reached',
    remainingAmount: (amt: string) => `${amt} left`,
    overPlanAmount: (amt: string) => `over plan by ${amt}`,
    lastBackupDate: (date: string) => `Last backup: ${date}`,
    noBackupYet: 'You do not have a backup yet.',
    makeBackup: 'Back up',
    balance: 'Balance',
    fromPlan: (amt: string) => `of ${amt} planned`,
    editPlan: '✏️ Edit plan',
    copyFrom: (monthName: string) => `Copy from ${monthName}`,
    copyConfirm: (month: string, prevMonth: string) => `Overwrite the plan for ${month} with the plan from ${prevMonth}?`,
    copiedPlan: (n: number) => `Copied plan (${n} items)`,
    editHint:
      'You can set a plan for an entire group or for subcategories. If a group has no own plan, the sum of subcategory plans (Σ) is used.',
  },
  settings: {
    categories: 'Categories',
    categoriesMenu: '🗂️ Categories',
    newCategory: '+ New category',
    newCategoryTitle: 'New category',
    editCategoryTitle: 'Edit category',
    name: 'Name',
    iconEmoji: 'Icon (emoji)',
    parentGroup: 'Parent group',
    noParent: '— none (top-level category) —',
    moveTxPrompt: (n: number) => `On delete: move ${n} transactions to`,
    moveTxAlert: (n: number) => `Choose where to move ${n} transactions from this category.`,
    hasChildrenAlert: 'This group has subcategories. Delete or move them to another group first.',
    deleteCatConfirm: (name: string) => `Delete category “${name}”?`,
    catAdded: 'Category added',
    catSaved: 'Category saved',
    catDeleted: 'Category deleted',
    moveUpAria: 'Move up',
    moveDownAria: 'Move down',
    appearance: 'Appearance',
    themeAuto: 'Auto',
    themeLight: 'Light',
    themeDark: 'Dark',
    appearanceHint: 'In Auto mode, the theme switches automatically with your system setting (iOS / macOS).',
    language: 'Language',
    languageHint: 'Changes the interface language. Custom category names remain unchanged.',
    backup: 'Backup',
    backupHint:
      'Data is stored only on this device. On iPhone, choose “Save to Files” → iCloud Drive. You can restore from the same file, including on another device.',
    backupMeta: (last: string, count: number) => `Last backup: ${last} · transactions: ${count}`,
    never: 'never',
    saveBackup: 'Save backup',
    restoreFromFile: 'Restore from file…',
    exportCsv: 'Export transactions to CSV (Numbers)',
    restoreConfirm: (when: string, count: number) =>
      `Restore backup from ${when}? (${count} transactions)\n\nCurrent data on this device will be replaced.`,
    restoreSuccess: 'Backup restored',
    restoreFailed: (msg: string) => `Failed to load backup: ${msg}`,
    about: 'About',
    aboutText: (persisted: boolean | null) =>
      `Home Expenses v${__APP_VERSION__} · Persistent storage: ${persisted === null ? 'unknown' : persisted ? 'yes' : 'no (add to Home Screen)'}`,
  },
  accounts: {
    menu: '💳 Accounts',
    title: 'Accounts',
    newAccount: '+ New account',
    newTitle: 'New account',
    editTitle: 'Edit account',
    name: 'Name',
    currency: 'Currency',
    initialBalance: 'Initial balance',
    archived: 'Archived',
    added: 'Account added',
    saved: 'Account saved',
    deleted: 'Account deleted',
    deleteConfirm: (name: string) => `Delete account “${name}”?`,
    sameAccountWarn: 'Choose a different destination account',
  },
  moneyok: {
    importBtn: 'Import from MoneyOK (.csv)',
    exportBtn: 'Export to MoneyOK (.csv)',
    importDone: (added: number, dup: number, accs: number, cats: number) =>
      `MoneyOK: added ${added}${dup > 0 ? `, duplicates: ${dup}` : ''}${accs > 0 ? `, accounts: +${accs}` : ''}${cats > 0 ? `, categories: +${cats}` : ''}`,
    exportDone: 'MoneyOK file exported',
    importFailed: (msg: string) => `MoneyOK import error: ${msg}`,
  },
  backup: {
    invalidFile: 'This is not a Wydatki backup file.',
    csvHeader: 'Date;Type;Amount;Group;Category;Note',
    csvExpense: 'Expense',
    csvIncome: 'Income',
  },
}

const TRANSLATIONS: Record<Lang, Translations> = { pl, uk, en }

export function getLang(): Lang {
  const v = localStorage.getItem(KEY)
  return v === 'pl' || v === 'uk' || v === 'en' ? v : 'pl'
}

export function getLocale(lang: Lang = getLang()): string {
  return LOCALES[lang]
}

export function getTranslations(lang: Lang = getLang()): Translations {
  return TRANSLATIONS[lang]
}

export function applyLang(lang: Lang) {
  document.documentElement.lang = lang
  document.title = TRANSLATIONS[lang].appTitle
}

export function setStoredLang(lang: Lang) {
  localStorage.setItem(KEY, lang)
  applyLang(lang)
}

export function initLang() {
  applyLang(getLang())
}

interface I18nCtxValue {
  lang: Lang
  setLang: (lang: Lang) => void
  locale: string
  t: Translations
}

const I18nCtx = createContext<I18nCtxValue>({
  lang: 'pl',
  setLang: () => {},
  locale: LOCALES.pl,
  t: pl,
})

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getLang)

  const setLang = (next: Lang) => {
    setStoredLang(next)
    setLangState(next)
  }

  return (
    <I18nCtx.Provider value={{ lang, setLang, locale: LOCALES[lang], t: TRANSLATIONS[lang] }}>
      {children}
    </I18nCtx.Provider>
  )
}

export function useI18n() {
  return useContext(I18nCtx)
}
