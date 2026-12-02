import path from 'node:path';
import { expect, test } from '@playwright/test';

const screenshotDir = process.env.ARTIFACT_SCREENSHOT_DIR;

test.describe('Fase 1 — Validação Offline-First & Sync Multi-Navegador', () => {
  test('sincroniza tarefas criadas offline no Navegador A para o Navegador B e suporta reload sem internet', async ({
    browser,
  }) => {
    const contextA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const contextB = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    const uniqueEmail = `sync-${Date.now()}@chronos.local`;
    const password = 'ChronosOfflinePassword123!';

    // 1. Validar RNF de carregamento inicial (< 1.5s)
    const loadStart = Date.now();
    await pageA.goto('/');
    await expect(pageA.getByTestId('submit-auth')).toBeVisible();
    const initialLoadMs = Date.now() - loadStart;
    console.log(`[RNF Performance] Carregamento inicial PWA: ${initialLoadMs} ms (< 1500 ms)`);
    expect(initialLoadMs).toBeLessThan(1500);

    // 2. Registrar usuário no Navegador A
    await pageA.getByTestId('tab-register').click();
    await pageA.getByTestId('input-name').fill('Ada Lovelace');
    await pageA.getByTestId('input-email').fill(uniqueEmail);
    await pageA.getByTestId('input-password').fill(password);
    if (screenshotDir) {
      await pageA.screenshot({ path: path.join(screenshotDir, 'phase1-auth-screen.png') });
    }
    await pageA.getByTestId('submit-auth').click();

    await expect(pageA.getByTestId('input-new-task')).toBeVisible();
    await expect(pageA.getByTestId('sync-status-badge')).toHaveAttribute(
      'data-sync-state',
      'synced',
    );

    // 3. Logar com o mesmo usuário no Navegador B
    await pageB.goto('/');
    await pageB.getByTestId('input-email').fill(uniqueEmail);
    await pageB.getByTestId('input-password').fill(password);
    await pageB.getByTestId('submit-auth').click();

    await expect(pageB.getByTestId('input-new-task')).toBeVisible();
    await expect(pageB.getByTestId('sync-status-badge')).toHaveAttribute(
      'data-sync-state',
      'synced',
    );

    // 4. Desconectar Navegador A da internet (Offline-First Real)
    await contextA.setOffline(true);
    await expect(pageA.getByTestId('sync-status-badge')).toHaveAttribute(
      'data-sync-state',
      'offline',
    );

    // 5. Capturar tarefa offline em < 3s (RNF de captura rápida)
    const captureStart = Date.now();
    const taskTitle = 'Validar replicação lógica offline entre dois PCs';
    await pageA.getByTestId('input-new-task').fill(taskTitle);
    await pageA.getByTestId('btn-add-task').click();
    await expect(pageA.getByText(taskTitle)).toBeVisible();
    const captureElapsedMs = Date.now() - captureStart;
    console.log(`[RNF Performance] Captura de tarefa offline: ${captureElapsedMs} ms (< 3000 ms)`);
    expect(captureElapsedMs).toBeLessThan(3000);

    // Deve haver mutação pendente na fila local ps_crud
    await expect(pageA.getByTestId('pending-mutations-count')).toBeVisible();
    if (screenshotDir) {
      await pageA.screenshot({
        path: path.join(screenshotDir, 'phase1-browser-a-offline-queue.png'),
      });
    }

    // 6. Reload (F5) no Navegador A AINDA OFFLINE -> PWA + OPFS preservam sessão e dados!
    await pageA.reload();
    await expect(pageA.getByText(taskTitle)).toBeVisible();

    // Navegador B ainda não deve ver a tarefa enquanto o Navegador A está offline
    await expect(pageB.getByText(taskTitle)).toHaveCount(0);

    // 7. Reconectar Navegador A -> Upload automático -> WAL Postgres -> PowerSync -> Navegador B
    await contextA.setOffline(false);
    await expect(pageA.getByTestId('sync-status-badge')).toHaveAttribute(
      'data-sync-state',
      'synced',
    );

    await expect(pageB.getByText(taskTitle)).toBeVisible();
    if (screenshotDir) {
      await pageB.screenshot({
        path: path.join(screenshotDir, 'phase1-browser-b-synced.png'),
      });
    }

    await contextA.close();
    await contextB.close();
  });
});
