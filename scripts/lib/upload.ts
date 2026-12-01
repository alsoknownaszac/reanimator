/**
 * Shared upload helper for scripts
 */

export async function uploadWorkbook(
  baseUrl: string,
  fileBytes: Buffer,
  fileName: string,
): Promise<{ id: string; status: number; body: any }> {
  const form = new FormData();
  form.append(
    'file',
    new Blob([fileBytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    fileName,
  );

  const response = await fetch(`${baseUrl}/v1/analyses`, {
    method: 'POST',
    body: form,
    // Do NOT set Content-Type header - fetch sets it automatically with correct boundary
  });

  const body = await response.json();
  return { id: body.id, status: response.status, body };
}
