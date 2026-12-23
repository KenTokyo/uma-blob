/** Sends a ShaderMaterial's two programs through the Khronos reference compiler (`glslangValidator`), dressed exactly the way three.js dresses them
 * before it hands them to the graphics chip (version line, the GLSL 3.00 conversion defines, precision, the built-in uniforms and attributes,
 * the colour-space helpers). A typo, a mixed int/float, a reserved word or a missing return is found here, offline, and not on the phone.
 *
 * When the validator is not installed `glslangAvailable()` says so and callers skip the check (the game itself never needs it). */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as THREE from 'three';

const PRECISION = ['float', 'int', 'sampler2D', 'samplerCube', 'sampler3D', 'sampler2DArray', 'sampler2DShadow', 'samplerCubeShadow', 'sampler2DArrayShadow', 'isampler2D', 'isampler3D', 'isamplerCube', 'isampler2DArray', 'usampler2D', 'usampler3D', 'usamplerCube', 'usampler2DArray']
  .map((t) => `precision highp ${t};`).join('\n');

const defineLines = (defines: Record<string, string | number | boolean> = {}) => Object.entries(defines).map(([k, v]) => `#define ${k} ${v}`).join('\n');

/** the text three.js puts in front of a ShaderMaterial's vertex shader (WebGL 2) */
export function vertexPrefix(name: string, defines: Record<string, string | number | boolean> = {}) {
  return [
    '#version 300 es',
    '#define attribute in', '#define varying out', '#define texture2D texture',
    PRECISION, '#define HIGH_PRECISION', '#define SHADER_TYPE ShaderMaterial', `#define SHADER_NAME ${name}`,
    defineLines(defines),
    'uniform mat4 modelMatrix;', 'uniform mat4 modelViewMatrix;', 'uniform mat4 projectionMatrix;', 'uniform mat4 viewMatrix;', 'uniform mat3 normalMatrix;', 'uniform vec3 cameraPosition;', 'uniform bool isOrthographic;',
    'attribute vec3 position;', 'attribute vec3 normal;', 'attribute vec2 uv;',
    '',
  ].filter((l) => l !== '').join('\n') + '\n';
}

/** ... and in front of the fragment shader */
export function fragmentPrefix(name: string, defines: Record<string, string | number | boolean> = {}) {
  return [
    '#version 300 es',
    '#define varying in', 'layout(location = 0) out highp vec4 pc_fragColor;', '#define gl_FragColor pc_fragColor', '#define gl_FragDepthEXT gl_FragDepth',
    '#define texture2D texture', '#define textureCube texture', '#define texture2DProj textureProj', '#define texture2DLodEXT textureLod', '#define texture2DProjLodEXT textureProjLod',
    '#define textureCubeLodEXT textureLod', '#define texture2DGradEXT textureGrad', '#define texture2DProjGradEXT textureProjGrad', '#define textureCubeGradEXT textureGrad',
    PRECISION, '#define HIGH_PRECISION', '#define SHADER_TYPE ShaderMaterial', `#define SHADER_NAME ${name}`,
    defineLines(defines),
    'uniform mat4 viewMatrix;', 'uniform vec3 cameraPosition;', 'uniform bool isOrthographic;',
    THREE.ShaderChunk.colorspace_pars_fragment,
    'vec4 linearToOutputTexel( vec4 value ) { return LinearTransferOETF( vec4( value.rgb, value.a ) ); }',
    'float luminance( const in vec3 rgb ) { const vec3 weights = vec3( 0.2126, 0.7152, 0.0722 ); return dot( weights, rgb ); }',
    '',
  ].filter((l) => l !== '').join('\n') + '\n';
}

let found: boolean | null = null;
export function glslangAvailable() {
  if (found === null) found = !spawnSync('glslangValidator', ['--version'], { encoding: 'utf8' }).error;
  return found;
}

export interface Checked { ok: boolean; log: string }

/** one stage through the validator */
function run(stage: 'vert' | 'frag', source: string): Checked {
  const dir = mkdtempSync(join(tmpdir(), 'glsl-'));
  const file = join(dir, `s.${stage}`);
  try {
    writeFileSync(file, source);
    const r = spawnSync('glslangValidator', ['-S', stage, file], { encoding: 'utf8' });
    const log = `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(new RegExp(file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), `<${stage}>`).trim();
    return { ok: r.status === 0, log };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** both programs of one material; `log` holds what the validator said (with line numbers counted from the top of the dressed program) */
export function validate(name: string, vertexShader: string, fragmentShader: string, defines: Record<string, string | number | boolean> = {}) {
  const v = run('vert', vertexPrefix(name, defines) + vertexShader);
  const f = run('frag', fragmentPrefix(name, defines) + fragmentShader);
  return { ok: v.ok && f.ok, vertex: v, fragment: f };
}
