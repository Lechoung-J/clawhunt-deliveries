/**
 * 输入预设加载：优先读取随包静态 JSON（./data/*.json），
 * 失败或字段非法时回退到构建时由 02_inputs 同一份文件内联的内置副本，
 * 保证纯离线 / 缺文件时页面仍可工作且不白屏。
 */

import { embeddedInputs } from 'virtual:lamp-inputs';
import { validateInputPreset } from './kinematics.js';

export const PRESET_CATALOG = [
  { id: 'default_lamp', label: '标准选型', file: 'data/default_lamp.json' },
  { id: 'boundary_lamp', label: '边界测试', file: 'data/boundary_lamp.json' },
];

export function getPresetEntry(id) {
  return PRESET_CATALOG.find((entry) => entry.id === id) || null;
}

export async function loadInputPreset(id) {
  const entry = getPresetEntry(id);
  if (!entry) throw new Error(`未知输入预设：${id}`);
  const embedded = embeddedInputs[id];
  let fetchError = null;

  try {
    const url = new URL(`./${entry.file}`, document.baseURI).href;
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (parseError) {
      throw new Error(`JSON 解析失败：${parseError.message}`);
    }
    const validation = validateInputPreset(json);
    if (!validation.ok) throw new Error(`字段校验失败：${validation.errors.join('；')}`);
    if (json.id !== id) throw new Error(`预设 id 不匹配：${json.id}`);
    return {
      input: json,
      source: 'fetch',
      notice: null,
      diagnostics: { id, file: entry.file, fetched: true, error: null },
    };
  } catch (error) {
    fetchError = error;
  }

  const embeddedValidation = validateInputPreset(embedded);
  if (!embeddedValidation.ok) {
    throw new Error(`内置预设 ${id} 无效：${embeddedValidation.errors.join('；')}`);
  }
  return {
    input: JSON.parse(JSON.stringify(embedded)),
    source: 'embedded-fallback',
    notice: '预设文件不可用，已使用内置副本',
    diagnostics: {
      id,
      file: entry.file,
      fetched: false,
      error: fetchError?.message || '未知错误',
    },
  };
}
