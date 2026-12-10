import {useEffect, useState} from 'react';
import {api} from '../services/api.js';
import {useResource} from '../components/DataView.jsx';

// V11 (F-020, D-V11-012): серверный список. Поиск, сортировка, фильтры и страница уходят на сервер
// (q, sort, page, pageSize), ответ — { page, pageSize, total, items }. Ввод поиска применяется с задержкой 300 мс,
// любая смена условий (адрес, поиск, сортировка, фильтры) возвращает на первую страницу. Устаревший запрос отменяет useResource.
// Без page/pageSize сервер по-прежнему отдаёт массив — им пользуются формы выбора и старые клиенты.
export function usePagedList(path, {pageSize = 50, sort: initialSort = '', filters = {}, map} = {}) {
  const [page, setPage] = useState(1);
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSortState] = useState(initialSort);
  const filterKey = JSON.stringify(filters);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);
  useEffect(() => { setPage(1); }, [path, query, sort, filterKey]);

  const params = new URLSearchParams({page: String(page), pageSize: String(pageSize)});
  if (sort) params.set('sort', sort);
  if (query) params.set('q', query);
  for (const [name, value] of Object.entries(filters)) if (value !== '' && value != null && value !== false) params.set(name, String(value));
  const url = path + (path.includes('?') ? '&' : '?') + params;
  const [response, retry] = useResource(url, signal => api(url, {signal}));
  const data = response.data || {};
  const items = Array.isArray(data.items) ? (map ? data.items.map(map) : data.items) : response.status === 'success' ? [] : null;
  return {
    state: {...response, data: items},
    response: data, retry, page, setPage, pageSize: data.pageSize || pageSize, total: data.total,
    query: input, setQuery: setInput, sort, setSort: setSortState
  };
}
