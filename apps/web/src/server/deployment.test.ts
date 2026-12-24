import { describe,it,expect } from 'vitest';
import { assertProductionEnvironment } from './deployment';
const config=()=>({NODE_ENV:'production',TRADR_DEPLOYMENT:'production',DATABASE_URL:'postgresql://app:db-password-unique@db:5432/tradr',BETTER_AUTH_URL:'https://tradr.example.com',BETTER_AUTH_SECRET:'0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',TRADR_TRUST_PROXY:'1'});
describe('deployment configuration boundaries',()=>{
  it('accepts explicit HTTPS, private database and proxy contract',()=>expect(()=>assertProductionEnvironment(config())).not.toThrow());
  it.each(['http://tradr.example.com','https://tradr.example.com/path','https://tradr.example.com/','https://localhost','https://preview.invalid'])('rejects unsafe or ambiguous origin %s',origin=>{
    expect(()=>assertProductionEnvironment({...config(),BETTER_AUTH_URL:origin})).toThrow('BETTER_AUTH_URL');
  });
  it('refuses local fixture secret and missing database without exposing values',()=>{
    const env={...config(),BETTER_AUTH_SECRET:'local-only-private-example-value-123456',DATABASE_URL:'https://private:password@db.invalid/secret'};
    try {assertProductionEnvironment(env);throw new Error('Should reject');}catch(error){
      const message=(error as Error).message;expect(message).toContain('BETTER_AUTH_SECRET');expect(message).toContain('DATABASE_URL');expect(message).not.toContain(env.DATABASE_URL);expect(message).not.toContain(env.BETTER_AUTH_SECRET);
    }
  });
  it('requires explicit proxy trust and restricts extra origins',()=>{
    expect(()=>assertProductionEnvironment({...config(),TRADR_TRUST_PROXY:'0'})).toThrow('TRADR_TRUST_PROXY');
    expect(()=>assertProductionEnvironment({...config(),TRADR_TRUSTED_ORIGINS:'https://*.example.com'})).toThrow('TRADR_TRUSTED_ORIGINS');
    expect(()=>assertProductionEnvironment({...config(),TRADR_TRUSTED_ORIGINS:'https://preview.example.com'})).not.toThrow();
  });
});
