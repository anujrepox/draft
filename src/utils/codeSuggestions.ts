import { CodeLanguage } from './syntaxHighlight';

export type CompletionKind =
  | 'keyword'
  | 'type'
  | 'function'
  | 'snippet'
  | 'property'
  | 'tag'
  | 'symbol';

export interface CodeCompletionItem {
  label: string;
  kind: CompletionKind;
  detail?: string;
  /** Supports optional `$0` caret placement marker */
  insertText: string;
}

export interface CompletionContext {
  replaceStart: number;
  replaceEnd: number;
  prefix: string;
  items: CodeCompletionItem[];
}

const MAX_SYMBOL_SCAN_CHARS = 30000;
const MAX_LOCAL_SYMBOLS = 200;
const MAX_RESULTS = 8;

const s = (
  label: string,
  kind: CompletionKind,
  insertText: string = label,
  detail?: string,
): CodeCompletionItem => ({
  label,
  kind,
  insertText,
  detail,
});

const C_BASE_COMPLETIONS: CodeCompletionItem[] = [
  // Preprocessor & headers
  s('#include <stdio.h>', 'snippet', '#include <stdio.h>', 'Standard I/O'),
  s('#include <stdlib.h>', 'snippet', '#include <stdlib.h>', 'Standard library'),
  s('#include <string.h>', 'snippet', '#include <string.h>', 'C strings'),
  s('#include <math.h>', 'snippet', '#include <math.h>', 'Math functions'),
  s('#include <stdbool.h>', 'snippet', '#include <stdbool.h>', 'Boolean type'),
  s('#include <stdint.h>', 'snippet', '#include <stdint.h>', 'Fixed-width ints'),
  s('#include "..."', 'snippet', '#include "$0"', 'Local header'),
  s('#define', 'keyword', '#define $0', 'Macro definition'),
  s('#ifndef', 'keyword', '#ifndef $0\n#define \n\n#endif', 'Header guard'),
  s('#ifdef', 'keyword', '#ifdef $0\n\n#endif'),
  s('#pragma once', 'keyword', '#pragma once'),

  // Types & storage
  s('int', 'type'),
  s('char', 'type'),
  s('float', 'type'),
  s('double', 'type'),
  s('void', 'type'),
  s('long', 'type'),
  s('short', 'type'),
  s('unsigned', 'type'),
  s('signed', 'type'),
  s('bool', 'type'),
  s('size_t', 'type'),
  s('int32_t', 'type'),
  s('int64_t', 'type'),
  s('uint8_t', 'type'),
  s('uint32_t', 'type'),
  s('uint64_t', 'type'),
  s('FILE', 'type'),
  s('const', 'keyword'),
  s('static', 'keyword'),
  s('extern', 'keyword'),
  s('inline', 'keyword'),
  s('volatile', 'keyword'),
  s('typedef', 'keyword'),
  s('struct', 'snippet', 'struct $0 {\n  \n};', 'Struct block'),
  s('enum', 'snippet', 'enum $0 {\n  \n};', 'Enum block'),
  s('union', 'keyword'),
  s('sizeof', 'function', 'sizeof($0)'),
  s('NULL', 'keyword'),
  s('true', 'keyword'),
  s('false', 'keyword'),
  s('return', 'keyword'),
  s('break', 'keyword'),
  s('continue', 'keyword'),
  s('default', 'keyword'),

  // Control flow snippets
  s('main', 'snippet', 'int main(void) {\n  $0\n  return 0;\n}', 'Entry point'),
  s('if', 'snippet', 'if ($0) {\n  \n}', 'If block'),
  s('else', 'snippet', 'else {\n  $0\n}'),
  s('else if', 'snippet', 'else if ($0) {\n  \n}'),
  s('for', 'snippet', 'for (int i = 0; i < $0; i++) {\n  \n}', 'For loop'),
  s('while', 'snippet', 'while ($0) {\n  \n}', 'While loop'),
  s('do', 'snippet', 'do {\n  $0\n} while ();'),
  s('switch', 'snippet', 'switch ($0) {\n  case :\n    break;\n  default:\n    break;\n}'),

  // Standard library functions
  s('printf', 'function', 'printf("$0\\n");', 'stdio.h'),
  s('fprintf', 'function', 'fprintf(stderr, "$0\\n");', 'stdio.h'),
  s('sprintf', 'function', 'sprintf($0);', 'stdio.h'),
  s('snprintf', 'function', 'snprintf($0);', 'stdio.h'),
  s('scanf', 'function', 'scanf("$0", &);', 'stdio.h'),
  s('fgets', 'function', 'fgets($0, sizeof(), stdin);', 'stdio.h'),
  s('puts', 'function', 'puts("$0");', 'stdio.h'),
  s('fopen', 'function', 'fopen("$0", "r")', 'stdio.h'),
  s('fclose', 'function', 'fclose($0);', 'stdio.h'),
  s('malloc', 'function', 'malloc(sizeof($0))', 'stdlib.h'),
  s('calloc', 'function', 'calloc($0, sizeof())', 'stdlib.h'),
  s('realloc', 'function', 'realloc($0, )', 'stdlib.h'),
  s('free', 'function', 'free($0);', 'stdlib.h'),
  s('memcpy', 'function', 'memcpy($0, , );', 'string.h'),
  s('memset', 'function', 'memset($0, 0, sizeof());', 'string.h'),
  s('strlen', 'function', 'strlen($0)', 'string.h'),
  s('strcmp', 'function', 'strcmp($0, )', 'string.h'),
  s('strcpy', 'function', 'strcpy($0, );', 'string.h'),
  s('EXIT_SUCCESS', 'keyword'),
  s('EXIT_FAILURE', 'keyword'),
];

const CPP_EXTRA_COMPLETIONS: CodeCompletionItem[] = [
  s('#include <iostream>', 'snippet', '#include <iostream>', 'C++ I/O streams'),
  s('#include <vector>', 'snippet', '#include <vector>', 'Dynamic array'),
  s('#include <string>', 'snippet', '#include <string>', 'std::string'),
  s('#include <algorithm>', 'snippet', '#include <algorithm>', 'sort, find, etc.'),
  s('#include <unordered_map>', 'snippet', '#include <unordered_map>', 'Hash map'),
  s('#include <map>', 'snippet', '#include <map>', 'Ordered map'),
  s('#include <set>', 'snippet', '#include <set>', 'Ordered set'),
  s('#include <memory>', 'snippet', '#include <memory>', 'Smart pointers'),
  s('#include <cmath>', 'snippet', '#include <cmath>', 'Math utilities'),
  s('#include <bits/stdc++.h>', 'snippet', '#include <bits/stdc++.h>', 'All std headers'),

  s('using namespace std;', 'snippet', 'using namespace std;', 'Namespace std'),
  s('std::cout', 'snippet', 'std::cout << $0 << "\\n";', 'Output stream'),
  s('std::cin', 'snippet', 'std::cin >> $0;', 'Input stream'),
  s('std::cerr', 'snippet', 'std::cerr << $0 << "\\n";', 'Error stream'),
  s('std::endl', 'property'),
  s('std::vector', 'type', 'std::vector<$0>', 'Dynamic array'),
  s('std::string', 'type', 'std::string'),
  s('std::string_view', 'type', 'std::string_view'),
  s('std::unordered_map', 'type', 'std::unordered_map<$0, >'),
  s('std::map', 'type', 'std::map<$0, >'),
  s('std::set', 'type', 'std::set<$0>'),
  s('std::pair', 'type', 'std::pair<$0, >'),
  s('std::optional', 'type', 'std::optional<$0>'),
  s('std::unique_ptr', 'type', 'std::unique_ptr<$0>'),
  s('std::shared_ptr', 'type', 'std::shared_ptr<$0>'),
  s('std::make_unique', 'function', 'std::make_unique<$0>()'),
  s('std::make_shared', 'function', 'std::make_shared<$0>()'),
  s('std::sort', 'function', 'std::sort($0.begin(), .end());'),
  s('std::move', 'function', 'std::move($0)'),
  s('std::getline', 'function', 'std::getline(std::cin, $0);'),
  s('std::to_string', 'function', 'std::to_string($0)'),

  s('cout', 'snippet', 'cout << $0 << "\\n";', 'Stream output'),
  s('cin', 'snippet', 'cin >> $0;', 'Stream input'),
  s('endl', 'keyword'),
  s('nullptr', 'keyword'),
  s('auto', 'keyword'),
  s('constexpr', 'keyword'),
  s('noexcept', 'keyword'),
  s('override', 'keyword'),
  s('virtual', 'keyword'),
  s('final', 'keyword'),
  s('namespace', 'snippet', 'namespace $0 {\n\n}'),
  s('class', 'snippet', 'class $0 {\npublic:\n  \nprivate:\n  \n};', 'Class block'),
  s('template', 'snippet', 'template <typename T>\n$0', 'Template'),
  s('public:', 'keyword'),
  s('private:', 'keyword'),
  s('protected:', 'keyword'),
  s('try', 'snippet', 'try {\n  $0\n} catch (const std::exception& e) {\n  \n}'),
  s('throw', 'keyword'),
  s('new', 'keyword'),
  s('delete', 'keyword'),
  s('static_cast', 'function', 'static_cast<$0>()'),
  s('dynamic_cast', 'function', 'dynamic_cast<$0>()'),
  s('push_back', 'function', 'push_back($0)'),
  s('emplace_back', 'function', 'emplace_back($0)'),
  s('begin', 'function', 'begin()'),
  s('end', 'function', 'end()'),
  s('size', 'function', 'size()'),
  s('empty', 'function', 'empty()'),
];

const CPP_STD_MEMBERS: CodeCompletionItem[] = [
  s('cout', 'snippet', 'cout << $0 << "\\n";', 'Output stream'),
  s('cin', 'snippet', 'cin >> $0;', 'Input stream'),
  s('cerr', 'snippet', 'cerr << $0 << "\\n";', 'Error stream'),
  s('endl', 'property'),
  s('vector', 'type', 'vector<$0>'),
  s('string', 'type', 'string'),
  s('string_view', 'type', 'string_view'),
  s('unordered_map', 'type', 'unordered_map<$0, >'),
  s('map', 'type', 'map<$0, >'),
  s('set', 'type', 'set<$0>'),
  s('unordered_set', 'type', 'unordered_set<$0>'),
  s('pair', 'type', 'pair<$0, >'),
  s('tuple', 'type', 'tuple<$0>'),
  s('optional', 'type', 'optional<$0>'),
  s('unique_ptr', 'type', 'unique_ptr<$0>'),
  s('shared_ptr', 'type', 'shared_ptr<$0>'),
  s('make_unique', 'function', 'make_unique<$0>()'),
  s('make_shared', 'function', 'make_shared<$0>()'),
  s('sort', 'function', 'sort($0.begin(), .end());'),
  s('reverse', 'function', 'reverse($0.begin(), .end());'),
  s('find', 'function', 'find($0.begin(), .end(), )'),
  s('max', 'function', 'max($0, )'),
  s('min', 'function', 'min($0, )'),
  s('swap', 'function', 'swap($0, );'),
  s('move', 'function', 'move($0)'),
  s('getline', 'function', 'getline(std::cin, $0);'),
  s('to_string', 'function', 'to_string($0)'),
  s('stoi', 'function', 'stoi($0)'),
  s('size_t', 'type'),
];

const C_INCLUDE_HEADERS: CodeCompletionItem[] = [
  s('stdio.h', 'property', 'stdio.h>'),
  s('stdlib.h', 'property', 'stdlib.h>'),
  s('string.h', 'property', 'string.h>'),
  s('math.h', 'property', 'math.h>'),
  s('stdbool.h', 'property', 'stdbool.h>'),
  s('stdint.h', 'property', 'stdint.h>'),
  s('ctype.h', 'property', 'ctype.h>'),
  s('time.h', 'property', 'time.h>'),
  s('errno.h', 'property', 'errno.h>'),
  s('limits.h', 'property', 'limits.h>'),
  s('assert.h', 'property', 'assert.h>'),
];

const CPP_INCLUDE_HEADERS: CodeCompletionItem[] = [
  s('iostream', 'property', 'iostream>'),
  s('vector', 'property', 'vector>'),
  s('string', 'property', 'string>'),
  s('algorithm', 'property', 'algorithm>'),
  s('map', 'property', 'map>'),
  s('set', 'property', 'set>'),
  s('unordered_map', 'property', 'unordered_map>'),
  s('unordered_set', 'property', 'unordered_set>'),
  s('memory', 'property', 'memory>'),
  s('utility', 'property', 'utility>'),
  s('tuple', 'property', 'tuple>'),
  s('optional', 'property', 'optional>'),
  s('fstream', 'property', 'fstream>'),
  s('sstream', 'property', 'sstream>'),
  s('cmath', 'property', 'cmath>'),
  s('cstdio', 'property', 'cstdio>'),
  s('cstdlib', 'property', 'cstdlib>'),
  s('chrono', 'property', 'chrono>'),
  s('thread', 'property', 'thread>'),
  s('bits/stdc++.h', 'property', 'bits/stdc++.h>'),
  ...C_INCLUDE_HEADERS,
];

const JS_COMPLETIONS: CodeCompletionItem[] = [
  s('const', 'keyword', 'const $0 = '),
  s('let', 'keyword', 'let $0 = '),
  s('function', 'snippet', 'function $0() {\n  \n}'),
  s('async function', 'snippet', 'async function $0() {\n  \n}'),
  s('return', 'keyword'),
  s('if', 'snippet', 'if ($0) {\n  \n}'),
  s('else', 'snippet', 'else {\n  $0\n}'),
  s('else if', 'snippet', 'else if ($0) {\n  \n}'),
  s('for', 'snippet', 'for (let i = 0; i < $0; i++) {\n  \n}'),
  s('for...of', 'snippet', 'for (const item of $0) {\n  \n}'),
  s('while', 'snippet', 'while ($0) {\n  \n}'),
  s('switch', 'snippet', 'switch ($0) {\n  case :\n    break;\n  default:\n    break;\n}'),
  s('try', 'snippet', 'try {\n  $0\n} catch (err) {\n  \n}'),
  s('import', 'snippet', "import { $0 } from '';"),
  s('export', 'keyword'),
  s('export default', 'keyword'),
  s('async', 'keyword'),
  s('await', 'keyword'),
  s('class', 'snippet', 'class $0 {\n  constructor() {\n    \n  }\n}'),
  s('new', 'keyword'),
  s('typeof', 'keyword'),
  s('instanceof', 'keyword'),
  s('true', 'keyword'),
  s('false', 'keyword'),
  s('null', 'keyword'),
  s('undefined', 'keyword'),
  s('console.log', 'function', 'console.log($0);', 'Log output'),
  s('console.error', 'function', 'console.error($0);'),
  s('console.warn', 'function', 'console.warn($0);'),
  s('document.querySelector', 'function', "document.querySelector('$0')"),
  s('document.querySelectorAll', 'function', "document.querySelectorAll('$0')"),
  s('document.getElementById', 'function', "document.getElementById('$0')"),
  s('addEventListener', 'function', "addEventListener('$0', (e) => {\n  \n});"),
  s('fetch', 'function', "fetch('$0')"),
  s('JSON.stringify', 'function', 'JSON.stringify($0, null, 2)'),
  s('JSON.parse', 'function', 'JSON.parse($0)'),
  s('Promise.all', 'function', 'Promise.all([$0])'),
  s('setTimeout', 'function', 'setTimeout(() => {\n  $0\n}, 0);'),
  s('setInterval', 'function', 'setInterval(() => {\n  $0\n}, 1000);'),
  s('map', 'function', 'map(($0) => )'),
  s('filter', 'function', 'filter(($0) => )'),
  s('reduce', 'function', 'reduce((acc, $0) => acc, )'),
  s('forEach', 'function', 'forEach(($0) => {\n  \n});'),
  s('find', 'function', 'find(($0) => )'),
  s('includes', 'function', 'includes($0)'),
  s('push', 'function', 'push($0)'),
  s('length', 'property'),
];

const TS_EXTRA_COMPLETIONS: CodeCompletionItem[] = [
  s('interface', 'snippet', 'interface $0 {\n  \n}'),
  s('type', 'snippet', 'type $0 = '),
  s('enum', 'snippet', 'enum $0 {\n  \n}'),
  s('string', 'type'),
  s('number', 'type'),
  s('boolean', 'type'),
  s('unknown', 'type'),
  s('void', 'type'),
  s('never', 'type'),
  s('Record', 'type', 'Record<string, $0>'),
  s('Partial', 'type', 'Partial<$0>'),
  s('Required', 'type', 'Required<$0>'),
  s('Readonly', 'type', 'Readonly<$0>'),
  s('Pick', 'type', 'Pick<$0, >'),
  s('Omit', 'type', 'Omit<$0, >'),
  s('Promise', 'type', 'Promise<$0>'),
  s('useState', 'function', 'const [$0, set] = useState();', 'React hook'),
  s('useEffect', 'function', 'useEffect(() => {\n  $0\n}, []);', 'React hook'),
  s('useMemo', 'function', 'useMemo(() => $0, []);', 'React hook'),
  s('useCallback', 'function', 'useCallback(($0) => {\n  \n}, []);', 'React hook'),
  s('useRef', 'function', 'useRef<$0>(null);', 'React hook'),
  s('React.FC', 'type', 'React.FC<$0>'),
  s('readonly', 'keyword'),
  s('implements', 'keyword'),
  s('satisfies', 'keyword'),
  s('keyof', 'keyword'),
];

const PYTHON_COMPLETIONS: CodeCompletionItem[] = [
  s('def', 'snippet', 'def $0():\n    '),
  s('async def', 'snippet', 'async def $0():\n    '),
  s('class', 'snippet', 'class $0:\n    def __init__(self):\n        pass'),
  s('if', 'snippet', 'if $0:\n    '),
  s('elif', 'snippet', 'elif $0:\n    '),
  s('else', 'snippet', 'else:\n    $0'),
  s('for', 'snippet', 'for item in $0:\n    '),
  s('while', 'snippet', 'while $0:\n    '),
  s('try', 'snippet', 'try:\n    $0\nexcept Exception as e:\n    print(e)'),
  s('with', 'snippet', "with open('$0', 'r') as f:\n    "),
  s('import', 'keyword', 'import $0'),
  s('from', 'snippet', 'from $0 import '),
  s('return', 'keyword'),
  s('yield', 'keyword'),
  s('lambda', 'keyword', 'lambda x: $0'),
  s('True', 'keyword'),
  s('False', 'keyword'),
  s('None', 'keyword'),
  s('self', 'keyword'),
  s('print', 'function', 'print($0)'),
  s('len', 'function', 'len($0)'),
  s('range', 'function', 'range($0)'),
  s('enumerate', 'function', 'enumerate($0)'),
  s('zip', 'function', 'zip($0, )'),
  s('isinstance', 'function', 'isinstance($0, )'),
  s('list', 'type'),
  s('dict', 'type'),
  s('set', 'type'),
  s('tuple', 'type'),
  s('str', 'type'),
  s('int', 'type'),
  s('float', 'type'),
  s('bool', 'type'),
  s('if __name__ == "__main__":', 'snippet', 'if __name__ == "__main__":\n    $0'),
  s('append', 'function', 'append($0)'),
  s('import cv2', 'snippet', 'import cv2\nimport numpy as np\n$0', 'OpenCV & NumPy'),
  s('cv2.VideoCapture', 'function', 'cv2.VideoCapture(${0:0})', 'Open camera or video feed'),
  s('cv2.imshow', 'function', "cv2.imshow('${1:Frame}', ${0:frame})", 'Display vision frame'),
  s('cv2.waitKey', 'function', 'cv2.waitKey(${0:1})', 'Yield frame & read key'),
  s('cv2.destroyAllWindows', 'function', 'cv2.destroyAllWindows()', 'Close vision windows'),
  s('cv2.detect_objects', 'function', 'cv2.detect_objects(${0:frame}, threshold=0.45)', 'AI COCO object detector'),
  s('cv2.draw_detections', 'function', 'cv2.draw_detections(${0:frame}, detections)', 'Draw detection boxes & labels'),
  s('cv2.cvtColor', 'function', 'cv2.cvtColor(${0:frame}, cv2.COLOR_BGR2HSV)', 'Convert color space'),
  s('cv2.GaussianBlur', 'function', 'cv2.GaussianBlur(${0:frame}, (11, 11), 0)', 'Gaussian blur'),
  s('cv2.inRange', 'function', 'cv2.inRange(${0:hsv}, lower, upper)', 'HSV mask threshold'),
  s('cv2.findContours', 'function', 'cv2.findContours(${0:mask}, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)'),
  s('cv2.circle', 'function', 'cv2.circle(${0:frame}, (x, y), radius, (0, 255, 255), 2)'),
  s('cv2.rectangle', 'function', 'cv2.rectangle(${0:frame}, (x1, y1), (x2, y2), (0, 255, 0), 2)'),
  s('cv2.line', 'function', 'cv2.line(${0:frame}, pt1, pt2, (0, 0, 255), 2)'),
  s('cv2.putText', 'function', "cv2.putText(${0:frame}, text, (16, 36), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (0, 0, 255), 2)"),
];

const HTML_COMPLETIONS: CodeCompletionItem[] = [
  s('!DOCTYPE html', 'snippet', '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>$0</title>\n</head>\n<body>\n  \n</body>\n</html>', 'HTML5 boilerplate'),
  s('div', 'tag', '<div>$0</div>'),
  s('span', 'tag', '<span>$0</span>'),
  s('p', 'tag', '<p>$0</p>'),
  s('a', 'tag', '<a href="$0"></a>'),
  s('button', 'tag', '<button type="button">$0</button>'),
  s('input', 'tag', '<input type="text" placeholder="$0" />'),
  s('form', 'tag', '<form>\n  $0\n</form>'),
  s('label', 'tag', '<label>$0</label>'),
  s('section', 'tag', '<section>\n  $0\n</section>'),
  s('header', 'tag', '<header>\n  $0\n</header>'),
  s('main', 'tag', '<main>\n  $0\n</main>'),
  s('footer', 'tag', '<footer>\n  $0\n</footer>'),
  s('nav', 'tag', '<nav>\n  $0\n</nav>'),
  s('ul', 'tag', '<ul>\n  <li>$0</li>\n</ul>'),
  s('ol', 'tag', '<ol>\n  <li>$0</li>\n</ol>'),
  s('li', 'tag', '<li>$0</li>'),
  s('h1', 'tag', '<h1>$0</h1>'),
  s('h2', 'tag', '<h2>$0</h2>'),
  s('h3', 'tag', '<h3>$0</h3>'),
  s('img', 'tag', '<img src="$0" alt="" />'),
  s('script', 'tag', '<script>\n  $0\n</script>'),
  s('style', 'tag', '<style>\n  $0\n</style>'),
  s('link', 'tag', '<link rel="stylesheet" href="$0" />'),
  s('meta', 'tag', '<meta name="$0" content="" />'),
  s('svg', 'tag', '<svg viewBox="0 0 24 24" fill="none">\n  $0\n</svg>'),
  s('class', 'property', 'class="$0"'),
  s('id', 'property', 'id="$0"'),
  s('href', 'property', 'href="$0"'),
  s('src', 'property', 'src="$0"'),
  s('type', 'property', 'type="$0"'),
  s('placeholder', 'property', 'placeholder="$0"'),
  s('aria-label', 'property', 'aria-label="$0"'),
];

const CSS_COMPLETIONS: CodeCompletionItem[] = [
  s('display: flex;', 'property', 'display: flex;'),
  s('display: grid;', 'property', 'display: grid;'),
  s('display: block;', 'property', 'display: block;'),
  s('display: inline-flex;', 'property', 'display: inline-flex;'),
  s('display: none;', 'property', 'display: none;'),
  s('flex-direction: column;', 'property', 'flex-direction: column;'),
  s('justify-content: center;', 'property', 'justify-content: center;'),
  s('justify-content: space-between;', 'property', 'justify-content: space-between;'),
  s('align-items: center;', 'property', 'align-items: center;'),
  s('grid-template-columns', 'property', 'grid-template-columns: repeat($0, minmax(0, 1fr));'),
  s('gap', 'property', 'gap: $0;'),
  s('position: relative;', 'property', 'position: relative;'),
  s('position: absolute;', 'property', 'position: absolute;'),
  s('position: fixed;', 'property', 'position: fixed;'),
  s('position: sticky;', 'property', 'position: sticky;'),
  s('width', 'property', 'width: $0;'),
  s('height', 'property', 'height: $0;'),
  s('min-height', 'property', 'min-height: $0;'),
  s('max-width', 'property', 'max-width: $0;'),
  s('margin', 'property', 'margin: $0;'),
  s('padding', 'property', 'padding: $0;'),
  s('background-color', 'property', 'background-color: $0;'),
  s('color', 'property', 'color: $0;'),
  s('border', 'property', 'border: 1px solid $0;'),
  s('border-radius', 'property', 'border-radius: $0;'),
  s('font-family', 'property', 'font-family: $0;'),
  s('font-size', 'property', 'font-size: $0;'),
  s('font-weight', 'property', 'font-weight: $0;'),
  s('line-height', 'property', 'line-height: $0;'),
  s('text-align: center;', 'property', 'text-align: center;'),
  s('overflow: hidden;', 'property', 'overflow: hidden;'),
  s('opacity', 'property', 'opacity: $0;'),
  s('z-index', 'property', 'z-index: $0;'),
  s('cursor: pointer;', 'property', 'cursor: pointer;'),
  s('transition', 'property', 'transition: all 150ms ease$0;'),
  s('transform', 'property', 'transform: $0;'),
  s('box-shadow', 'property', 'box-shadow: $0;'),
  s('@media', 'keyword', '@media (max-width: 768px) {\n  $0\n}'),
  s('@keyframes', 'keyword', '@keyframes $0 {\n  from {\n    \n  }\n  to {\n    \n  }\n}'),
];

const SQL_COMPLETIONS: CodeCompletionItem[] = [
  s('SELECT', 'keyword', 'SELECT $0 FROM '),
  s('SELECT * FROM', 'snippet', 'SELECT * FROM $0;'),
  s('INSERT INTO', 'snippet', 'INSERT INTO $0 () VALUES ();'),
  s('UPDATE', 'snippet', 'UPDATE $0 SET  WHERE ;'),
  s('DELETE FROM', 'snippet', 'DELETE FROM $0 WHERE ;'),
  s('CREATE TABLE', 'snippet', 'CREATE TABLE $0 (\n  id SERIAL PRIMARY KEY\n);'),
  s('WHERE', 'keyword'),
  s('ORDER BY', 'keyword', 'ORDER BY $0 DESC'),
  s('GROUP BY', 'keyword', 'GROUP BY $0'),
  s('HAVING', 'keyword'),
  s('LEFT JOIN', 'keyword', 'LEFT JOIN $0 ON '),
  s('INNER JOIN', 'keyword', 'INNER JOIN $0 ON '),
  s('LIMIT', 'keyword'),
  s('DISTINCT', 'keyword'),
  s('COUNT(*)', 'function', 'COUNT(*)'),
  s('COALESCE', 'function', 'COALESCE($0, )'),
  s('RETURNING', 'keyword'),
];

const SHELL_COMPLETIONS: CodeCompletionItem[] = [
  s('#!/usr/bin/env bash', 'snippet', '#!/usr/bin/env bash\nset -euo pipefail\n$0'),
  s('echo', 'function', 'echo "$0"'),
  s('printf', 'function', 'printf "$0\\n"'),
  s('export', 'keyword', 'export $0='),
  s('source', 'keyword'),
  s('if', 'snippet', 'if [ $0 ]; then\n  \nfi'),
  s('for', 'snippet', 'for item in $0; do\n  \ndone'),
  s('while', 'snippet', 'while [ $0 ]; do\n  \ndone'),
  s('mkdir -p', 'function', 'mkdir -p $0'),
  s('curl', 'function', 'curl -fsSL "$0"'),
  s('grep', 'function', 'grep -rn "$0" .'),
  s('chmod +x', 'function', 'chmod +x $0'),
  s('local', 'keyword'),
];

const JAVA_COMPLETIONS: CodeCompletionItem[] = [
  s('public static void main', 'snippet', 'public static void main(String[] args) {\n  $0\n}', 'Main method'),
  s('System.out.println', 'function', 'System.out.println($0);', 'Print line'),
  s('System.out.print', 'function', 'System.out.print($0);', 'Print inline'),
  s('Scanner', 'snippet', 'Scanner sc = new Scanner(System.in);\n$0', 'Input scanner'),
  s('import java.util.*', 'snippet', 'import java.util.*;\n$0', 'Import java.util'),
  s('public class', 'snippet', 'public class $0 {\n  \n}', 'Class declaration'),
  s('class', 'snippet', 'class $0 {\n  \n}'),
  s('interface', 'snippet', 'interface $0 {\n  \n}'),
  s('enum', 'snippet', 'enum $0 {\n  \n}'),
  s('@Override', 'keyword', '@Override'),
  s('String', 'type'),
  s('int', 'type'),
  s('long', 'type'),
  s('double', 'type'),
  s('float', 'type'),
  s('boolean', 'type'),
  s('char', 'type'),
  s('void', 'type'),
  s('ArrayList', 'type', 'ArrayList<$0>'),
  s('HashMap', 'type', 'HashMap<$0, >'),
  s('HashSet', 'type', 'HashSet<$0>'),
  s('StringBuilder', 'type', 'StringBuilder $0 = new StringBuilder();'),
  s('public', 'keyword'),
  s('private', 'keyword'),
  s('protected', 'keyword'),
  s('static', 'keyword'),
  s('final', 'keyword'),
  s('return', 'keyword'),
  s('new', 'keyword'),
  s('if', 'snippet', 'if ($0) {\n  \n}'),
  s('else', 'snippet', 'else {\n  $0\n}'),
  s('for', 'snippet', 'for (int i = 0; i < $0; i++) {\n  \n}'),
  s('while', 'snippet', 'while ($0) {\n  \n}'),
  s('try', 'snippet', 'try {\n  $0\n} catch (Exception e) {\n  e.printStackTrace();\n}'),
  s('true', 'keyword'),
  s('false', 'keyword'),
  s('null', 'keyword'),
];

function getCatalogForLanguage(language: CodeLanguage): CodeCompletionItem[] {
  switch (language) {
    case 'c':
      return C_BASE_COMPLETIONS;
    case 'cpp':
      return [...CPP_EXTRA_COMPLETIONS, ...C_BASE_COMPLETIONS];
    case 'java':
      return JAVA_COMPLETIONS;
    case 'javascript':
      return JS_COMPLETIONS;
    case 'typescript':
      return [...TS_EXTRA_COMPLETIONS, ...JS_COMPLETIONS];
    case 'python':
      return PYTHON_COMPLETIONS;
    case 'html':
    case 'xml':
    case 'svg':
      return HTML_COMPLETIONS;
    case 'css':
      return CSS_COMPLETIONS;
    case 'sql':
      return SQL_COMPLETIONS;
    case 'shell':
      return SHELL_COMPLETIONS;
    case 'json':
      return [s('true', 'keyword'), s('false', 'keyword'), s('null', 'keyword')];
    case 'yaml':
      return [s('true', 'keyword'), s('false', 'keyword'), s('null', 'keyword')];
    case 'markdown':
      return [
        s('```', 'snippet', '```$0\n\n```', 'Code fence'),
        s('link', 'snippet', '[$0](https://)', 'Markdown link'),
      ];
    default:
      return [];
  }
}

export function extractDocumentSymbols(code: string): string[] {
  if (!code) return [];
  const sample = code.slice(0, MAX_SYMBOL_SCAN_CHARS);
  const seen = new Set<string>();
  const regex = /\b[a-zA-Z_][a-zA-Z0-9_]{2,40}\b/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(sample)) !== null) {
    seen.add(match[0]);
    if (seen.size >= MAX_LOCAL_SYMBOLS) break;
  }
  return Array.from(seen);
}

/**
 * Lightweight single-line check to prevent autocomplete from popping up while typing
 * inside comments or plain string literals.
 */
function isInCommentOrPlainString(
  lineBeforeCursor: string,
  language: CodeLanguage,
): boolean {
  // Check C-style // line comment
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;

  for (let i = 0; i < lineBeforeCursor.length; i++) {
    const ch = lineBeforeCursor[i];
    const next = lineBeforeCursor[i + 1];

    if (!inSingle && !inDouble && !inBacktick) {
      if (
        (language === 'c' ||
          language === 'cpp' ||
          language === 'java' ||
          language === 'javascript' ||
          language === 'typescript' ||
          language === 'css') &&
        ch === '/' &&
        next === '/'
      ) {
        return true;
      }
      if (
        (language === 'python' || language === 'shell' || language === 'yaml') &&
        ch === '#'
      ) {
        return true;
      }
      if (language === 'sql' && ch === '-' && next === '-') {
        return true;
      }
    }

    if (ch === '\\') {
      i++;
      continue;
    }

    if (ch === '"' && !inSingle && !inBacktick) {
      inDouble = !inDouble;
    } else if (ch === "'" && !inDouble && !inBacktick) {
      inSingle = !inSingle;
    } else if (
      ch === '`' &&
      (language === 'javascript' || language === 'typescript') &&
      !inSingle &&
      !inDouble
    ) {
      inBacktick = !inBacktick;
    }
  }

  return inSingle || inDouble || inBacktick;
}

export function getCodeCompletions(params: {
  code: string;
  cursorIndex: number;
  language: CodeLanguage;
  documentSymbols: string[];
  forceManual?: boolean;
}): CompletionContext | null {
  const { code, cursorIndex, language, documentSymbols, forceManual = false } = params;

  if (language === 'text') return null;

  const safeCursor = Math.max(0, Math.min(code.length, cursorIndex));
  const lineStart = code.lastIndexOf('\n', Math.max(0, safeCursor - 1)) + 1;
  const lineBeforeCursor = code.slice(lineStart, safeCursor);

  // Special case 1: C / C++ `#include <...` header completion
  if ((language === 'c' || language === 'cpp') && /^\s*#\s*include\s*<([a-zA-Z0-9_./]*)$/.test(lineBeforeCursor)) {
    const m = lineBeforeCursor.match(/^\s*#\s*include\s*<([a-zA-Z0-9_./]*)$/);
    const prefix = m?.[1] || '';
    const replaceStart = safeCursor - prefix.length;
    const headers = language === 'cpp' ? CPP_INCLUDE_HEADERS : C_INCLUDE_HEADERS;
    const items = rankItems(headers, prefix, true);
    return items.length > 0
      ? { replaceStart, replaceEnd: safeCursor, prefix, items }
      : null;
  }

  // Special case 2: C / C++ `#` preprocessor line start
  if ((language === 'c' || language === 'cpp') && /^\s*(#[a-zA-Z0-9_]*)$/.test(lineBeforeCursor)) {
    const m = lineBeforeCursor.match(/^\s*(#[a-zA-Z0-9_]*)$/);
    const prefix = m?.[1] || '#';
    const replaceStart = safeCursor - prefix.length;
    const preproc = getCatalogForLanguage(language).filter((item) => item.label.startsWith('#'));
    const items = rankItems(preproc, prefix, true);
    return items.length > 0
      ? { replaceStart, replaceEnd: safeCursor, prefix, items }
      : null;
  }

  // Special case 3: C++ `std::` namespace member completion
  if (language === 'cpp' && /\bstd::([a-zA-Z0-9_]*)$/.test(lineBeforeCursor)) {
    const m = lineBeforeCursor.match(/\bstd::([a-zA-Z0-9_]*)$/);
    const prefix = m?.[1] || '';
    const replaceStart = safeCursor - prefix.length;
    const items = rankItems(CPP_STD_MEMBERS, prefix, true);
    return items.length > 0
      ? { replaceStart, replaceEnd: safeCursor, prefix, items }
      : null;
  }

  // Skip comments and plain string literals unless user manually hit Ctrl+Space outside comment
  if (isInCommentOrPlainString(lineBeforeCursor, language)) {
    return null;
  }

  // Special case 4: HTML `<tag` completion
  if (
    (language === 'html' || language === 'xml' || language === 'svg') &&
    /<([a-zA-Z!][a-zA-Z0-9-]*)$/.test(lineBeforeCursor)
  ) {
    const m = lineBeforeCursor.match(/<([a-zA-Z!][a-zA-Z0-9-]*)$/);
    const prefix = m?.[1] || '';
    const replaceStart = safeCursor - prefix.length - 1; // replace leading '<' too since snippets include '<...>'
    const tagItems = HTML_COMPLETIONS.filter((item) => item.kind === 'tag' || item.kind === 'snippet');
    const items = rankItems(tagItems, prefix, true);
    return items.length > 0
      ? { replaceStart, replaceEnd: safeCursor, prefix, items }
      : null;
  }

  // Standard identifier token extraction
  const tokenPattern =
    language === 'css' || language === 'html' || language === 'xml' || language === 'svg'
      ? /([a-zA-Z_@!][a-zA-Z0-9_-]*)$/
      : /([a-zA-Z_][a-zA-Z0-9_.]*)$/;

  const tokenMatch = lineBeforeCursor.match(tokenPattern);
  const rawToken = tokenMatch?.[1] || '';

  // Support `console.l` in JS/TS or plain trailing word after `.`
  let prefix = rawToken;
  let replaceStart = safeCursor - rawToken.length;
  const endsWithDotMember =
    (language === 'javascript' || language === 'typescript') &&
    /\.[a-zA-Z0-9_]*$/.test(rawToken);

  if (endsWithDotMember && !rawToken.startsWith('console.') && !rawToken.startsWith('document.') && !rawToken.startsWith('JSON.') && !rawToken.startsWith('Promise.')) {
    const dotIdx = rawToken.lastIndexOf('.');
    const memberPrefix = rawToken.slice(dotIdx + 1);
    prefix = memberPrefix;
    replaceStart = safeCursor - memberPrefix.length;
    if (!forceManual && memberPrefix.length === 0) {
      return null;
    }
  }

  // Minimum length rule for automatic popup: 2 chars (or 1 char after `.`, or 0+ chars if Ctrl+Space)
  if (!forceManual) {
    const minAutoLen = endsWithDotMember ? 1 : 2;
    if (prefix.length < minAutoLen) {
      return null;
    }
  }

  const catalog = getCatalogForLanguage(language);
  const seenLabels = new Set(catalog.map((c) => c.label));

  const symbolItems: CodeCompletionItem[] = [];
  for (let i = 0; i < documentSymbols.length; i++) {
    const sym = documentSymbols[i];
    if (sym === prefix || seenLabels.has(sym)) continue;
    symbolItems.push({
      label: sym,
      kind: 'symbol',
      detail: 'local',
      insertText: sym,
    });
  }

  const combined = [...catalog, ...symbolItems];
  const items = rankItems(combined, prefix, forceManual);

  if (items.length === 0) return null;
  return {
    replaceStart,
    replaceEnd: safeCursor,
    prefix,
    items,
  };
}

function rankItems(
  candidates: CodeCompletionItem[],
  prefix: string,
  allowEmptyPrefix: boolean,
): CodeCompletionItem[] {
  if (!prefix) {
    return allowEmptyPrefix ? candidates.slice(0, MAX_RESULTS) : [];
  }

  const lowerPrefix = prefix.toLowerCase();
  const exactPrefix: CodeCompletionItem[] = [];
  const ciPrefix: CodeCompletionItem[] = [];
  const substring: CodeCompletionItem[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i];
    const cleanInsert = item.insertText.replace('$0', '');
    // Hide exact redundant match unless snippet expands it further
    if (item.label === prefix && cleanInsert === prefix) {
      continue;
    }

    if (item.label.startsWith(prefix)) {
      exactPrefix.push(item);
    } else if (item.label.toLowerCase().startsWith(lowerPrefix)) {
      ciPrefix.push(item);
    } else if (lowerPrefix.length >= 2 && item.label.toLowerCase().includes(lowerPrefix)) {
      substring.push(item);
    }
  }

  return [...exactPrefix, ...ciPrefix, ...substring].slice(0, MAX_RESULTS);
}

export function applyCompletionToCode(
  code: string,
  context: CompletionContext,
  item: CodeCompletionItem,
): { nextCode: string; nextCursor: number } {
  const markerIdx = item.insertText.indexOf('$0');
  const cleanText =
    markerIdx === -1 ? item.insertText : item.insertText.replace('$0', '');
  const nextCode =
    code.slice(0, context.replaceStart) + cleanText + code.slice(context.replaceEnd);
  const nextCursor =
    markerIdx === -1
      ? context.replaceStart + cleanText.length
      : context.replaceStart + markerIdx;
  return { nextCode, nextCursor };
}
