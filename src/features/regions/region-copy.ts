import { choose, type Language } from "@/locales/messages";
export function regionText(lang: Language) {
  const t = (r: string, k: string, e: string) => choose(lang, r, k, e);
  return {
    title: t("Выбор региона", "Аймакты тандоо", "Select a region"),
    district: t("Район", "Район", "District"),
    village: t("Село", "Айыл", "Village"),
    select: t(
      "Выберите из списка",
      "Тизмеден тандаңыз",
      "Select from the list",
    ),
    gis: t("GIS-карта села", "Айылдын GIS картасы", "Village GIS map"),
    mapUnavailable: t(
      "Карта недоступна. Координаты участка можно ввести вручную.",
      "Карта ачылган жок. Координаттарды кол менен жазыңыз.",
      "Map unavailable. You can enter your plot coordinates manually.",
    ),
    request: t(
      "Заявка в рабочую лабораторию",
      "Лабораторияга талдоо үчүн арыз",
      "Request a laboratory analysis",
    ),
    hint: t(
      "Отметьте ваш участок на карте или введите его координаты.",
      "Участокту картада белгилеңиз же координаттарын жазыңыз.",
      "Mark your plot on the map or enter its coordinates.",
    ),
    signIn: t("Войти и подать заявку", "Кирип арыз берүү", "Sign in to submit"),
    name: t("Название участка", "Тилкенин аталышы", "Plot name"),
    area: t("Площадь, га", "Аянты, га", "Area, ha"),
    phone: t("Телефон для выезда", "Байланыш телефону", "Contact phone"),
    lat: t("Широта", "Кеңдик", "Latitude"),
    lon: t("Долгота", "Узундук", "Longitude"),
    send: t(
      "Зарегистрировать участок и подать заявку",
      "Тилкени каттап, арыз берүү",
      "Register plot and submit request",
    ),
    ok: t(
      "Участок зарегистрирован. Заявка в очереди лаборатории.",
      "Тилке катталды. Арыз лабораториянын кезегинде.",
      "Plot registered. Your request is in the laboratory queue.",
    ),
    invalid: t(
      "Проверьте данные участка, координаты и телефон.",
      "Тилкенин маалыматын, координаттарды жана телефонду текшериңиз.",
      "Check the plot details, coordinates and phone number.",
    ),
    unavailable: t(
      "Сохранить заявку не удалось. Попробуйте снова.",
      "Арыз сакталган жок. Кайра аракет кылыңыз.",
      "Could not save the request. Please retry.",
    ),
    training: t("Обучение", "Окутуу", "Training"),
    queue: t(
      "Очередь выездов по регионам",
      "Аймактар боюнча чыгуу кезеги",
      "Regional dispatch queue",
    ),
    count: t("Заявки", "Арыздар", "Requests"),
    region: t("Регион", "Аймак", "Region"),
  };
}
