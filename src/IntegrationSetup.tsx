import React from 'react';
import { Form, Modal, api, type Row } from './common';

export const providerNames = ['Shopify', 'WooCommerce', 'Custom REST', 'n8n'] as const;
export type Provider = typeof providerNames[number];

export function requestedProvider(): Provider | null {
    const name = new URLSearchParams(location.search).get('connect');
    return providerNames.find(provider => provider === name) || null;
}

const credentials: Record<Provider, string> = {
    Shopify: 'Shopify Admin access token',
    WooCommerce: 'Consumer key:consumer secret',
    'Custom REST': 'Bearer token',
    n8n: 'n8n API key'
};

export function IntegrationSetup({ provider, demo, store, connection, close, saved }: {
    provider: Provider;
    demo: boolean;
    store: Row;
    connection?: Row;
    close: () => void;
    saved: () => void;
}) {
    const query = '?connect=' + encodeURIComponent(provider);
    return <Modal title={'Connect ' + provider} close={close}>
        {demo ? <>
            <p>Choose a live workspace for {provider}. Your demo records stay in the demo store.</p>
            <div className="actions integration-auth">
                <button onClick={() => location.assign('/login' + query)}>Sign in</button>
                <button className="primary" onClick={() => location.assign('/register' + query)}>Create workspace</button>
            </div>
        </> : <>
            <p className="integration-help">Store: {store.store_name}. {provider === 'Shopify'
                ? 'Use your HTTPS myshopify.com store origin.'
                : 'Use an HTTPS origin listed in the server’s CONNECTOR_ORIGINS setting.'}</p>
            <Form fields={[
                { key: 'endpoint', label: 'HTTPS origin', type: 'url', value: connection?.endpoint },
                { key: 'secret', label: credentials[provider], type: 'password' }
            ]} close={close} submit="Verify connection" action={async fields => {
                await api('stores/' + store.store_id + '/connections', 'POST', { ...fields, provider });
                saved();
            }}/>
        </>}
    </Modal>;
}
