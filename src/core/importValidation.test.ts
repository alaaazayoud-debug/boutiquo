import { describe, expect, it } from 'vitest'
import { autoMapHeaders, validateImportRows } from './importValidation.ts'

describe('excel import validation', () => {
  it('auto-maps standard Arabic template headers', () => {
    const mapping = autoMapHeaders([
      'الباركود',
      'اسم الصنف',
      'القسم',
      'طريقة البيع',
      'سعر البيع',
      'عملة السعر',
      'سعر الشراء',
      'الكمية الموجودة',
      'الحد الأدنى',
    ])

    expect(mapping).toEqual({
      barcode: 'الباركود',
      name: 'اسم الصنف',
      categoryName: 'القسم',
      saleMode: 'طريقة البيع',
      salePrice: 'سعر البيع',
      currency: 'عملة السعر',
      costPrice: 'سعر الشراء',
      openingQty: 'الكمية الموجودة',
      minStock: 'الحد الأدنى',
    })
  })

  it('validates piece and weight rows, detects duplicates and row errors', () => {
    const mapping = {
      barcode: 'الباركود',
      name: 'اسم الصنف',
      categoryName: 'القسم',
      saleMode: 'طريقة البيع',
      salePrice: 'سعر البيع',
      currency: 'عملة السعر',
      costPrice: 'سعر الشراء',
      openingQty: 'الكمية الموجودة',
      minStock: 'الحد الأدنى',
    }

    const rows = [
      {
        الباركود: '6281001',
        'اسم الصنف': 'زيت دوار الشمس',
        القسم: 'زيوت',
        'طريقة البيع': 'قطعة',
        'سعر البيع': '450',
        'عملة السعر': 'ل.س',
        'سعر الشراء': '400',
        'الكمية الموجودة': '24',
        'الحد الأدنى': '5',
      },
      {
        الباركود: '',
        'اسم الصنف': 'كمون مطحون',
        القسم: 'بهارات',
        'طريقة البيع': 'وزن',
        'سعر البيع': '١٢٠',
        'عملة السعر': '$',
        'سعر الشراء': '90',
        'الكمية الموجودة': '3.5',
        'الحد الأدنى': '0.5',
      },
      {
        الباركود: '999',
        'اسم الصنف': 'شاي موجود مسبقاً',
        القسم: 'شاي وقهوة',
        'طريقة البيع': 'قطعة',
        'سعر البيع': '100',
        'الكمية الموجودة': '10',
      },
      {
        الباركود: '',
        'اسم الصنف': 'صنف خاطئ',
        القسم: 'بهارات',
        'طريقة البيع': 'مجهول',
        'سعر البيع': '-5',
        'الكمية الموجودة': 'abc',
      },
    ]

    const result = validateImportRows(rows, mapping, [
      { id: 'existing-1', name: 'شاي موجود مسبقا', categoryName: 'شاي وقهوة', barcode: '999' },
    ])

    expect(result.validNew).toHaveLength(2)
    expect(result.validNew[0]).toMatchObject({
      name: 'زيت دوار الشمس',
      saleMode: 'piece',
      salePricePiasters: 45000,
      costPricePiasters: 40000,
      openingStockBase: 24,
      minStockBase: 5,
      currency: 'SYP',
    })
    expect(result.validNew[1]).toMatchObject({
      name: 'كمون مطحون',
      saleMode: 'weight',
      salePricePiasters: 12000,
      openingStockBase: 3500,
      minStockBase: 500,
      currency: 'USD',
    })

    expect(result.duplicates).toHaveLength(1)
    expect(result.duplicates[0]?.existingProductId).toBe('existing-1')

    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]?.reasons).toHaveLength(3)
  })
})

